// Deploy as a Cloudflare Worker. Set secrets in the dashboard, never here.
const MAX_MESSAGES = 20;
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const allowed = env.APP_ORIGIN;
    const headers = { "Content-Type": "application/json", "Cache-Control": "no-store", "Vary": "Origin" };
    if (allowed && origin === allowed) headers["Access-Control-Allow-Origin"] = allowed;
    const reply = (status, data) => new Response(JSON.stringify(data), {status, headers});
    if (!allowed || origin !== allowed) return reply(403, {error:"Origin not allowed"});
    if (request.method === "OPTIONS") {
      headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
      headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization";
      return new Response(null, {status:204, headers});
    }
    if (request.method !== "POST") return reply(405, {error:"Method not allowed"});
    if (!env.APP_ACCESS_TOKEN || !env.OPENAI_API_KEY) return reply(503, {error:"Server not configured"});
    const auth = request.headers.get("Authorization") || "";
    // Compare fixed-length hashes rather than the raw secret.
    const hash = async s => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
    const a = await hash(auth), b = await hash("Bearer " + env.APP_ACCESS_TOKEN);
    let diff = 0; for (let i=0;i<a.length;i++) diff |= a[i]^b[i];
    if (diff) return reply(401, {error:"Invalid access token"});
    if (!env.RATE_LIMITER) return reply(503, {error:"Rate limiter not configured"});
    {
      const limit = await env.RATE_LIMITER.limit({key:"vevin"});
      if (!limit.success) return reply(429, {error:"Rate limit reached"});
    }
    if (Number(request.headers.get("Content-Length") || 0) > 64000) return reply(413, {error:"Request too large"});
    let body;
    try {
      const reader = request.body.getReader(); let size=0, parts=[];
      while (true) { const {done,value}=await reader.read(); if(done) break; size+=value.byteLength; if(size>64000) {await reader.cancel(); return reply(413,{error:"Request too large"});} parts.push(value); }
      const bytes=new Uint8Array(size); let pos=0; for(const part of parts){bytes.set(part,pos);pos+=part.length;}
      body=JSON.parse(new TextDecoder().decode(bytes));
    } catch { return reply(400,{error:"Invalid JSON"}); }
    if (!Array.isArray(body.messages) || !body.messages.length || body.messages.length>MAX_MESSAGES ||
        body.messages.some(m=>!m || !["user","assistant"].includes(m.role) || typeof m.content!=="string" || !m.content.trim() || m.content.length>4000) ||
        body.messages[body.messages.length-1].role!=="user") return reply(400,{error:"Invalid messages"});
    try {
      const upstream=await fetch("https://api.openai.com/v1/chat/completions",{
        method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+env.OPENAI_API_KEY},
        body:JSON.stringify({model:env.OPENAI_MODEL || "gpt-4o-mini",max_completion_tokens:700,
          messages:[{role:"system",content:"You are Vevin, a helpful, honest AI assistant."},...body.messages]})
      });
      if(!upstream.ok) return reply(upstream.status===429?429:502,{error:"AI service unavailable or quota exceeded"});
      const data=await upstream.json();
      const content=data.choices?.[0]?.message?.content;
      if(typeof content!=="string" || !content.trim()) return reply(502,{error:"Empty AI response"});
      return reply(200,{content:content.slice(0,4000)});
    } catch { return reply(502,{error:"AI service unavailable"}); }
  }
};
