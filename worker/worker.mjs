const ORIGIN = "https://alexmolty.github.io";
const encoder = new TextEncoder();
const MAX_BYTES = 95_000;
const headers = { "Access-Control-Allow-Origin": ORIGIN, "Access-Control-Allow-Methods": "GET, PUT, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Max-Age": "600", "Vary": "Origin", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const json = (body, status=200) => Response.json(body,{status,headers});
const digest = async text => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(text))),n=>n.toString(16).padStart(2,"0")).join("");
const revision = records => digest(JSON.stringify(records));
async function authorized(request, env) {
  const match = /^Bearer ([\x21-\x7E]{16,200})$/.exec(request.headers.get("Authorization") || "");
  if (!match || typeof env.EDITOR_TOKEN !== "string" || env.EDITOR_TOKEN.length < 20) return false;
  const a = await digest(match[1]), b = await digest(env.EDITOR_TOKEN);
  let diff = 0; for(let i=0;i<a.length;i++) diff |= a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
const plain = (s,max) => typeof s==="string" && s.trim().length>0 && s.length<=max && !/[\u0000-\u001f]/.test(s);
const fiction = s => typeof s === "string" && /^ס(?: [א-ת]{3})?$/.test(s);
const code = s => plain(s,40) && (/^\d+(?:\.\d+)*$/.test(s) || fiction(s));
function validData(records) {
  if(!Array.isArray(records)||records.length>500) return false;
  const ids = new Set();
  return records.every(r=>{
    if(!r||typeof r!=="object"||!plain(r.name,200)||!plain(r.id,100)||!/^[A-Za-z0-9_-]+$/.test(r.id)||ids.has(r.id)||!Array.isArray(r.items)||r.items.length>1500) return false;
    ids.add(r.id);
    return r.items.every(i=>i&&typeof i==="object"&&((i.type==="point"&&code(i.value))||(i.type==="range"&&code(i.from)&&code(i.to)&&fiction(i.from)===fiction(i.to)&&i.from!=="ס"&&i.to!=="ס")));
  });
}
function upstream(env) {
  if(!/^[a-f0-9]{24}$/.test(env.JSONBIN_BIN_ID||"")||typeof env.JSONBIN_ACCESS_KEY!=="string"||!env.JSONBIN_ACCESS_KEY) throw Error("Not configured");
  return "https://api.jsonbin.io/v3/b/"+env.JSONBIN_BIN_ID;
}
async function getRecord(env) {
  const res=await fetch(upstream(env)+"/latest",{headers:{"X-Access-Key":env.JSONBIN_ACCESS_KEY},redirect:"error"});
  if(!res.ok) throw Error("Read failed");
  const {record}=await res.json();
  if(!validData(record)) throw Error("Invalid database");
  return {record,revision:await revision(record)};
}
export default {
  async fetch(request,env) {
    const url=new URL(request.url), origin=request.headers.get("Origin");
    if(origin&&origin!==ORIGIN)return json({error:"Origin forbidden"},403);
    if(url.pathname!=="/api/locations")return json({error:"Not found"},404);
    if(request.method==="OPTIONS")return new Response(null,{status:204,headers});
    if(request.method==="GET"){
      try{return json(await getRecord(env));}catch{return json({error:"Database unavailable"},502);}
    }
    if(request.method!=="PUT")return json({error:"Method forbidden"},405);
    if(origin!==ORIGIN||!await authorized(request,env))return json({error:"Editing requires authorization"},401);
    if(!(request.headers.get("Content-Type")||"").startsWith("application/json"))return json({error:"Invalid content type"},415);
    if(Number(request.headers.get("Content-Length")||0)>MAX_BYTES)return json({error:"Too large"},413);
    const reader=request.body?.getReader();
    if(!reader)return json({error:"Invalid body"},400);
    const chunks=[];let length=0;
    try {for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>MAX_BYTES){await reader.cancel();return json({error:"Too large"},413);}chunks.push(value);}} catch {return json({error:"Invalid body"},400);}
    const raw=new Uint8Array(length);let offset=0;for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.byteLength;}
    let payload;try{payload=JSON.parse(new TextDecoder().decode(raw));}catch{return json({error:"Invalid JSON"},400);}
    if(!payload||typeof payload.revision!=="string"||!validData(payload.record))return json({error:"Invalid locations"},400);
    try {
      const before = await getRecord(env);
      if(before.revision!==payload.revision)return json({error:"Database changed. Sync and try again."},409);
      const body=JSON.stringify(payload.record);
      const res=await fetch(upstream(env),{method:"PUT",headers:{"Content-Type":"application/json","X-Access-Key":env.JSONBIN_ACCESS_KEY,"X-Bin-Versioning":"true"},body,redirect:"error"});
      if(!res.ok)return json({error:"Save failed"},502);
      return json({revision:await revision(payload.record)});
    }catch{return json({error:"Database unavailable"},502);}
  }
};
