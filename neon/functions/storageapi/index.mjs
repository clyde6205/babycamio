const enc = new TextEncoder();
const allowedOrigins = new Set(["https://babycam.io","https://www.babycam.io","https://babycamio-staging-git-neon-1c6a1b-clydeusazohomailcoms-projects.vercel.app"]);
let jwksCache = null;
const b64urlDecode = (s) => Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")), c=>c.charCodeAt(0));
const hex = (bytes) => Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
const awsEncode = (s) => encodeURIComponent(s).replace(/[!'()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
async function sha256(s){return crypto.subtle.digest("SHA-256",enc.encode(s));}
async function hmac(key,data){const k=await crypto.subtle.importKey("raw",key,{name:"HMAC",hash:"SHA-256"},false,["sign"]);return new Uint8Array(await crypto.subtle.sign("HMAC",k,typeof data==="string"?enc.encode(data):data));}
function cors(req){const origin=req.headers.get("origin")||"";if(origin&&!allowedOrigins.has(origin))return null;return {"Access-Control-Allow-Origin":origin||"https://babycam.io","Access-Control-Allow-Headers":"authorization, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Max-Age":"86400",Vary:"Origin"};}
function json(req,data,status=200){const h=cors(req);if(!h)return new Response("Forbidden origin",{status:403});return Response.json(data,{status,headers:{...h,"Cache-Control":"no-store"}});}
async function verifyToken(req){
 const h=req.headers.get("authorization")||"";if(!h.toLowerCase().startsWith("bearer "))throw new Error("Authentication required");
 const token=h.slice(7),parts=token.split(".");if(parts.length!==3)throw new Error("Invalid token");
 const header=JSON.parse(new TextDecoder().decode(b64urlDecode(parts[0]))),payload=JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1])));
 if(!jwksCache||Date.now()-jwksCache.at>300000){const r=await fetch(process.env.NEON_AUTH_JWKS_URL);if(!r.ok)throw new Error("Unable to load authentication keys");jwksCache={at:Date.now(),keys:(await r.json()).keys||[]};}
 const jwk=jwksCache.keys.find(k=>k.kid===header.kid);if(!jwk)throw new Error("Unknown authentication key");
 const key=await crypto.subtle.importKey("jwk",jwk,{name:"Ed25519"},false,["verify"]);
 const valid=await crypto.subtle.verify("Ed25519",key,b64urlDecode(parts[2]),enc.encode(parts[0]+"."+parts[1]));
 const issuer=new URL(process.env.NEON_AUTH_BASE_URL).origin,now=Math.floor(Date.now()/1000);
 if(!valid||payload.iss!==issuer||!payload.sub||!payload.exp||payload.exp<=now||(payload.nbf&&payload.nbf>now))throw new Error("Invalid or expired sign-in session");
 return {id:payload.sub,email:payload.email||"",token};
}
async function api(path,user,method="GET",body,prefer){
 const base=process.env.NEON_DATA_API_URL.replace(/\/+$/,""),headers={"Content-Type":"application/json"};
 if(user?.token)headers.Authorization="Bearer "+user.token;if(prefer)headers.Prefer=prefer;
 const r=await fetch(base+"/"+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
 const text=await r.text();let data=null;try{data=text?JSON.parse(text):null;}catch{data=text;}
 if(!r.ok)throw new Error(typeof data==="object"?(data.message||data.details||data.hint||data.error||"Database request failed"):"Database request failed");
 return data;
}
async function isAdmin(user){const rows=await api("user_roles?user_id=eq."+encodeURIComponent(user.id)+"&role=eq.admin&select=role&limit=1",user);return Array.isArray(rows)&&rows.length>0;}
function safeKey(key){return typeof key==="string"&&key.length>0&&key.length<=1024&&!key.startsWith("/")&&!key.split("/").some(p=>p===".."||p===".");}
async function canAccess(bucket,key,user,action,admin){
 if(!["recordings","sponsor-videos"].includes(bucket))return false;
 if(bucket==="sponsor-videos"){
  if(action==="upload"||action==="delete")return admin;if(admin)return true;
  const rows=await api("sponsor_videos?storage_path=eq."+encodeURIComponent(key)+"&is_active=eq.true&select=id&limit=1",user);
  return Array.isArray(rows)&&rows.length>0;
 }
 return admin||key.startsWith(user.id+"/");
}
async function presign(method,bucket,key,expires){
 const endpoint=new URL(process.env.AWS_ENDPOINT_URL_S3),region=process.env.AWS_REGION;
 const date=new Date(),amzDate=date.toISOString().replace(/[:-]|\.\d{3}/g,""),dateStamp=amzDate.slice(0,8),scope=dateStamp+"/"+region+"/s3/aws4_request";
 const basePath=endpoint.pathname.replace(/\/+$/,""),canonicalUri=basePath+"/"+awsEncode(bucket)+"/"+key.split("/").map(awsEncode).join("/");
 const params={"X-Amz-Algorithm":"AWS4-HMAC-SHA256","X-Amz-Credential":process.env.AWS_ACCESS_KEY_ID+"/"+scope,"X-Amz-Date":amzDate,"X-Amz-Expires":String(expires),"X-Amz-SignedHeaders":"host"};
 const canonicalQuery=Object.keys(params).sort().map(k=>awsEncode(k)+"="+awsEncode(params[k])).join("&");
 const canonicalRequest=method+"\n"+canonicalUri+"\n"+canonicalQuery+"\nhost:"+endpoint.host+"\n\nhost\nUNSIGNED-PAYLOAD";
 const stringToSign="AWS4-HMAC-SHA256\n"+amzDate+"\n"+scope+"\n"+hex(await sha256(canonicalRequest));
 const kDate=await hmac(enc.encode("AWS4"+process.env.AWS_SECRET_ACCESS_KEY),dateStamp),kRegion=await hmac(kDate,region),kService=await hmac(kRegion,"s3"),kSigning=await hmac(kService,"aws4_request");
 return endpoint.origin+canonicalUri+"?"+canonicalQuery+"&X-Amz-Signature="+hex(await hmac(kSigning,stringToSign));
}
const handler={async fetch(req){
 const h=cors(req);if(!h)return new Response("Forbidden origin",{status:403});if(req.method==="OPTIONS")return new Response(null,{status:204,headers:h});if(req.method!=="POST")return json(req,{error:"Method not allowed"},405);
 try{
  const user=await verifyToken(req),body=await req.json(),action=new URL(req.url).pathname.replace(/\/+$/,"").split("/").pop(),bucket=body.bucket,key=body.key,admin=await isAdmin(user);
  if(!safeKey(key))return json(req,{error:"Invalid object path"},400);
  if(action==="upload-url"){
   if(!(await canAccess(bucket,key,user,"upload",admin)))return json(req,{error:"Not authorized to upload this object"},403);
   if(!body.upsert){const rows=await api("storage.objects?bucket_id=eq."+encodeURIComponent(bucket)+"&name=eq."+encodeURIComponent(key)+"&select=id&limit=1",user);if(rows?.length)return json(req,{error:"Object already exists"},409);}
   return json(req,{signedUrl:await presign("PUT",bucket,key,300),headers:{"Content-Type":body.contentType||"application/octet-stream"},path:key});
  }
  if(action==="confirm-upload"){
   if(!(await canAccess(bucket,key,user,"upload",admin)))return json(req,{error:"Not authorized to confirm this upload"},403);
   await api("storage.objects?on_conflict=bucket_id,name",user,"POST",{bucket_id:bucket,name:key,owner_id:user.id,metadata:{size:Number(body.size)||0,mimetype:body.contentType||"application/octet-stream"}},"resolution=merge-duplicates,return=minimal");
   return json(req,{path:key});
  }
  if(action==="download-url"){
   if(!(await canAccess(bucket,key,user,"download",admin)))return json(req,{error:"Not authorized to read this object"},403);
   return json(req,{signedUrl:await presign("GET",bucket,key,Math.max(30,Math.min(Number(body.expiresIn)||3600,604800))),path:key});
  }
  if(action==="delete"){
   if(!Array.isArray(body.keys)||body.keys.length<1||body.keys.length>50)return json(req,{error:"Invalid object list"},400);
   for(const k of body.keys){if(!safeKey(k)||!(await canAccess(bucket,k,user,"delete",admin)))return json(req,{error:"Not authorized to delete this object"},403);}
   for(const k of body.keys){const url=await presign("DELETE",bucket,k,60),deleted=await fetch(url,{method:"DELETE"});if(!deleted.ok&&deleted.status!==404)throw new Error("Object delete failed");await api("storage.objects?bucket_id=eq."+encodeURIComponent(bucket)+"&name=eq."+encodeURIComponent(k),user,"DELETE");}
   return json(req,{data:body.keys.map(name=>({name}))});
  }
  return json(req,{error:"Unknown storage action"},404);
 }catch(error){const msg=error instanceof Error?error.message:"Storage request failed",status=/Authentication required|Invalid token|Invalid or expired|Unknown authentication key/i.test(msg)?401:400;return json(req,{error:msg},status);}
}};
export default handler;
