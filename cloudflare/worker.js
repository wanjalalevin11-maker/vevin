
const MODEL="@cf/google/gemma-4-26b-a4b-it", DAILY=100, enc=new TextEncoder();
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");
const rand=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
const sha=async s=>hex(await crypto.subtle.digest("SHA-256",enc.encode(s)));
async function hashPw(pw,salt){
  const k=await crypto.subtle.importKey("raw",enc.encode(pw),"PBKDF2",false,["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:enc.encode(salt),iterations:100000},k,256));
}
export default { async fetch(req,env){
  const headers={"Access-Control-Allow-Origin":env.APP_ORIGIN,"Access-Control-Allow-Headers":"Authorization, Content-Type","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Vary":"Origin","Cache-Control":"no-store"};
  const json=(d,status=200)=>new Response(JSON.stringify(d),{status,headers:{...headers,"Content-Type":"application/json"}});
  const fail=(error,status)=>json({error},status);
  const limited=async key=>!(await env.RATE_LIMITER.limit({key})).success;
  // Public published sites: sandboxed, no network requests or form posts
  const site=req.method==="GET"&&new URL(req.url).pathname.match(/^\/s\/([0-9a-f]{24})$/);
  if(site){
    const row=await env.DB.prepare("SELECT html FROM sites WHERE id=?").bind(site[1]).first();
    if(!row)return new Response("Site not found",{status:404});
    return new Response(row.html,{headers:{"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; form-action 'none'","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex","Referrer-Policy":"no-referrer","Cache-Control":"no-store"}});
  }
  if(req.headers.get("Origin")!==env.APP_ORIGIN)return fail("Origin not allowed",403);
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  const path=new URL(req.url).pathname;
  try{
    if(req.method==="GET"&&path==="/config")return json({googleClientId:env.GOOGLE_CLIENT_ID||null});
    if(req.method!=="POST")return fail("Not found",404);
    const raw=await req.text();
    if(raw.length>256000)return fail("Request too large",413);
    let body; try{body=JSON.parse(raw||"{}")||{}}catch{return fail("Invalid JSON",400)}
    const db=env.DB, token=(req.headers.get("Authorization")||"").replace(/^Bearer /,"");
    const session=async email=>{const t=rand(32);await db.prepare("INSERT INTO sessions VALUES(?,?,?)").bind(await sha(t),email,Date.now()+2592e6).run();return json({token:t,email})};

    // Authenticated chat sync and user-approved memory endpoints.
    const signedIn=async()=>db.prepare("SELECT email FROM sessions WHERE token=? AND expires>?").bind(await sha(token),Date.now()).first();
    if(path.startsWith("/chats/")){
      const account=await signedIn();
      if(!account)return fail("Please sign in.",401);
      const email=account.email;
      if(path==="/chats/list"){
        const rows=await db.prepare("SELECT id,title,agent,messages,updated FROM chats WHERE email=? ORDER BY updated DESC LIMIT 100").bind(email).all();
        const deleted=await db.prepare("SELECT id,deleted FROM chat_deletions WHERE email=?").bind(email).all();
        return json({chats:(rows.results||[]).map(r=>{let messages=[];try{messages=JSON.parse(r.messages)||[]}catch{}return {...r,messages}}),deleted:deleted.results||[]});
      }
      if(path==="/chats/sync"){
        const c=body.chat;
        if(!c||!["string","number"].includes(typeof c.id))return fail("Invalid chat.",400);
        const id=String(c.id);
        if(!id||id.length>64)return fail("Invalid chat ID.",400);
        const title=String(c.title||"New chat").slice(0,120);
        const agent=["","study","writing","business","code"].includes(c.agent)?c.agent:"";
        const messages=Array.isArray(c.msgs)?c.msgs.slice(-60).filter(m=>m&&["user","assistant"].includes(m.role)&&typeof m.content==="string").map(m=>({role:m.role,content:m.content.slice(0,12000)})):[];
        if(enc.encode(JSON.stringify(messages)).length>220000)return fail("This chat is too large to sync. Keep fewer recent messages.",413);
        const updated=Math.min(Math.max(Number(c.updated)||Date.now(),0),Date.now()+60000);
        const known=await db.prepare("SELECT 1 AS found FROM chats WHERE email=? AND id=?").bind(email,id).first();
        if(!known){const count=await db.prepare("SELECT COUNT(*) AS n FROM chats WHERE email=?").bind(email).first();if(count.n>=100)return fail("You have reached the 100 synced-chat limit. Delete an old chat first.",400)}
        const tomb=await db.prepare("SELECT deleted FROM chat_deletions WHERE email=? AND id=?").bind(email,id).first();
        if(tomb&&updated<=tomb.deleted)return json({ok:true,ignored:true});
        if(tomb)await db.prepare("DELETE FROM chat_deletions WHERE email=? AND id=?").bind(email,id).run();
        await db.prepare("INSERT INTO chats(id,email,title,agent,messages,updated) VALUES(?,?,?,?,?,?) ON CONFLICT(email,id) DO UPDATE SET title=excluded.title,agent=excluded.agent,messages=excluded.messages,updated=excluded.updated WHERE excluded.updated>=chats.updated").bind(id,email,title,agent,JSON.stringify(messages),updated).run();
        return json({ok:true});
      }
      if(path==="/chats/delete"){
        const id=String(body.id||"");
        if(!id||id.length>64)return fail("Invalid chat ID.",400);
        const now=Date.now();
        await db.batch([
          db.prepare("INSERT INTO chat_deletions(email,id,deleted) VALUES(?,?,?) ON CONFLICT(email,id) DO UPDATE SET deleted=MAX(deleted,excluded.deleted)").bind(email,id,now),
          db.prepare("DELETE FROM chats WHERE email=? AND id=?").bind(email,id)
        ]);
        return json({ok:true});
      }
      if(path==="/chats/delete-all"){
        const now=Date.now();
        await db.batch([
          db.prepare("INSERT INTO chat_deletions(email,id,deleted) SELECT email,id,? FROM chats WHERE email=? AND 1=1 ON CONFLICT(email,id) DO UPDATE SET deleted=MAX(deleted,excluded.deleted)").bind(now,email),
          db.prepare("DELETE FROM chats WHERE email=?").bind(email)
        ]);
        return json({ok:true});
      }
      return fail("Not found",404);
    }


    if(path==="/signup"||path==="/login"){
      if(await limited("auth:"+req.headers.get("CF-Connecting-IP")))return fail("Too many tries. Wait a minute.",429);
      const email=String(body.email||"").trim().toLowerCase(), pw=String(body.password||"");
      if(email.length>200||!/^[^@ ]+@[^@ ]+[.][^@ ]+$/.test(email))return fail("Enter a valid email.",400);
      if(pw.length<8||pw.length>200)return fail("Password needs at least 8 characters.",400);
      if(await limited("email:"+email))return fail("Too many tries. Wait a minute.",429);
      const user=await db.prepare("SELECT * FROM users WHERE email=?").bind(email).first();
      if(path==="/signup"){
        if(user)return fail("That email already has an account.",409);
        const salt=rand(16);
        await db.prepare("INSERT INTO users VALUES(?,?,?)").bind(email,await hashPw(pw,salt),salt).run();
      }else if(!user||!user.hash||await hashPw(pw,user.salt)!==user.hash)return fail("Wrong email or password.",401);
      return session(email);
    }
    if(path==="/google"){
      if(!env.GOOGLE_CLIENT_ID)return fail("Google sign-in is not set up.",400);
      const r=await fetch("https://oauth2.googleapis.com/tokeninfo?id_token="+encodeURIComponent(String(body.credential||"")));
      const g=r.ok?await r.json():null;
      if(!g||g.aud!==env.GOOGLE_CLIENT_ID||!/^(https:..)?accounts[.]google[.]com$/.test(g.iss)||String(g.email_verified)!=="true")return fail("Google sign-in failed.",401);
      const email=g.email.toLowerCase();
      const user=await db.prepare("SELECT hash FROM users WHERE email=?").bind(email).first();
      if(!user)await db.prepare("INSERT INTO users VALUES(?,NULL,NULL)").bind(email).run();
      else if(user.hash){
        // Password sign-ups are unverified; Google proves who owns the email
        await db.batch([db.prepare("UPDATE users SET hash=NULL,salt=NULL WHERE email=?").bind(email),db.prepare("DELETE FROM sessions WHERE email=?").bind(email)]);
      }
      return session(email);
    }
    if(path==="/logout"){await db.prepare("DELETE FROM sessions WHERE token=?").bind(await sha(token)).run();return json({ok:true})}
    if(path==="/publish"||path==="/unpublish"){
      const s=await db.prepare("SELECT email FROM sessions WHERE token=? AND expires>?").bind(await sha(token),Date.now()).first();
      if(!s)return fail("Please sign in.",401);
      if(await limited("pub:"+s.email))return fail("Too many tries. Wait a minute.",429);
      const id=/^[0-9a-f]{24}$/.test(body.id)?body.id:null;
      if(path==="/unpublish"){await db.prepare("DELETE FROM sites WHERE id=? AND email=?").bind(id,s.email).run();return json({ok:true})}
      const html=typeof body.html==="string"?body.html:"";
      if(!html.trim())return fail("There is nothing to publish.",400);
      if(id){
        const r=await db.prepare("UPDATE sites SET html=?,updated=? WHERE id=? AND email=?").bind(html,Date.now(),id,s.email).run();
        if(r.meta.changes)return json({id,url:new URL("/s/"+id,req.url).href});
      }
      const c=await db.prepare("SELECT COUNT(*) AS n FROM sites WHERE email=?").bind(s.email).first();
      if(c.n>=10)return fail("You have 10 published sites. Unpublish one first.",400);
      const nid=rand(12);
      await db.prepare("INSERT INTO sites VALUES(?,?,?,?)").bind(nid,s.email,html,Date.now()).run();
      return json({id:nid,url:new URL("/s/"+nid,req.url).href});
    }
    if(path!=="/")return fail("Not found",404);

    const s=await db.prepare("SELECT email FROM sessions WHERE token=? AND expires>?").bind(await sha(token),Date.now()).first();
    if(!s)return fail("Please sign in.",401);
    const who=s.email;
    if(await limited("chat:"+who))return fail("Too many messages. Wait a minute.",429);
    const messages=Array.isArray(body.messages)?body.messages.slice(-20).filter(m=>m&&["user","assistant"].includes(m.role)&&typeof m.content==="string"&&m.content).map(m=>({role:m.role,content:m.content.slice(0,body.agent==="builder"?30000:4000)})):[];
    if(!messages.length||messages[messages.length-1].role!=="user")return fail("Send a message.",400);
    {
      const day=new Date().toISOString().slice(0,10);
      const u=await db.prepare("INSERT INTO usage VALUES(?,?,1) ON CONFLICT(email,day) DO UPDATE SET n=n+1 RETURNING n").bind(who,day).first();
      if(u.n>DAILY)return fail("You have used today’s "+DAILY+" free messages.",429);
    }
    let system="You are Vevin, a helpful, accurate and honest AI assistant. Stay focused on the user’s actual question. Do not introduce unrelated people, companies, facts or reference notes. Never claim to have searched the web unless a research plugin supplied source material. When plugin material includes a source URL, cite it in Markdown. Use clear Markdown and fenced code blocks for code. Do not output placeholder strings such as repeated svg tokens unless the user explicitly asks for them. If uncertain, say so. Today is "+new Date().toISOString().slice(0,10)+".";
    const AGENTS={builder:"You build small web apps. Always reply with the complete updated app as ONE self-contained HTML file in a single html code block, with inline CSS and JavaScript and no external files, after one short sentence on what changed.",study:"You are a study helper. Explain step by step in simple words, then offer a short practice question.",writing:"You are a writing helper. Draft and correct messages, letters and CVs. Keep the person's meaning and tone.",business:"You are a business helper. Give practical low-cost ideas on pricing and marketing, suited to the person's location. State assumptions and do not invent figures.",code:"You are a code helper. Explain problems plainly and give working code in fenced blocks."};
    if(Object.hasOwn(AGENTS,body.agent))system+=" "+AGENTS[body.agent];
    if(body.ask===true)system+=' If a request is too unclear to do well, ask one question instead of guessing, ending your reply with a fenced block labelled ask containing only JSON like {"question":"...","options":["...","..."]} with 2 to 4 short options. Otherwise just answer.';
    const result=await env.AI.run(MODEL,{messages:[{role:"system",content:system},...messages],max_tokens:body.agent==="builder"?6000:2000,stream:body.stream===true,chat_template_kwargs:{enable_thinking:false}});
    if(body.stream===true)return new Response(result,{headers:{...headers,"Content-Type":"text/event-stream"}});
    const content=result?.choices?.[0]?.message?.content??result?.response;
    return content?json({content}):fail("Empty AI response",502);
  }catch(e){console.error(e);return fail("Something went wrong. Try again.",500)}
}};