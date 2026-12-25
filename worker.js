// Cloudflare Workers AI backend. Configure AI, APP_ORIGIN, APP_ACCESS_TOKEN and RATE_LIMITER in the dashboard.
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const headers = {"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin"};
    const reply = (status, data) => new Response(JSON.stringify(data), {status, headers});
    if (!env.APP_ORIGIN || origin !== env.APP_ORIGIN) return reply(403,{error:"Origin not allowed"});
    headers["Access-Control-Allow-Origin"] = env.APP_ORIGIN;
    if (request.method === "OPTIONS") {
      headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
      headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization";
      return new Response(null,{status:204,headers});
    }
    if (request.method !== "POST") return reply(405,{error:"Method not allowed"});
    if (!env.APP_ACCESS_TOKEN || !env.AI || !env.RATE_LIMITER) return reply(503,{error:"Server not configured"});
    const hash = async s => new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
    const a=await hash(request.headers.get("Authorization") || ""), b=await hash("Bearer "+env.APP_ACCESS_TOKEN);
    let diff=0; for(let i=0;i<a.length;i++) diff |= a[i]^b[i];
    if(diff) return reply(401,{error:"Invalid access token"});
    try {
      const limit=await env.RATE_LIMITER.limit({key:"vevin"});
      if(!limit.success) return reply(429,{error:"Rate limit reached"});
      if(Number(request.headers.get("Content-Length") || 0)>64000) return reply(413,{error:"Request too large"});
      const reader=request.body?.getReader(); if(!reader) return reply(400,{error:"Missing body"});
      let size=0, parts=[];
      while(true){const {done,value}=await reader.read(); if(done) break; size+=value.byteLength; if(size>64000){await reader.cancel();return reply(413,{error:"Request too large"});} parts.push(value);}
      const bytes=new Uint8Array(size); let pos=0; for(const part of parts){bytes.set(part,pos);pos+=part.length;}
      let body; try{body=JSON.parse(new TextDecoder().decode(bytes));}catch{return reply(400,{error:"Invalid JSON"});}
      if(!Array.isArray(body?.messages) || !body.messages.length || body.messages.length>20 || body.messages.some(m=>!m || !["user","assistant"].includes(m.role) || typeof m.content!=="string" || !m.content.trim() || m.content.length>4000) || body.messages[body.messages.length-1].role!=="user") return reply(400,{error:"Invalid messages"});
      const result=await env.AI.run("@cf/google/gemma-4-26b-a4b-it",{
        messages:[{role:"system",content:"You are Vevin, a helpful and honest AI assistant."},...body.messages.map(({role,content})=>({role,content}))],
        max_tokens:700
      });
      const content=result?.response;
      if(typeof content!=="string" || !content.trim()) return reply(502,{error:"Empty AI response"});
      return reply(200,{content:content.slice(0,4000)});
    } catch {return reply(502,{error:"AI service unavailable"});}
  }
};
