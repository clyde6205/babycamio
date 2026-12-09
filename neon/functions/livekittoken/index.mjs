const enc=new TextEncoder();
const allowedOrigins=new Set(["https://babycam.io","https://www.babycam.io","https://babycamio-staging-git-neon-1c6a1b-clydeusazohomailcoms-projects.vercel.app"]);
let jwksCache=null;
const decode=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")),c=>c.charCodeAt(0));
const b64url=s=>Buffer.from(s).toString("base64url");
function cors(req){const origin=req.headers.get("origin")||"";if(origin&&!allowedOrigins.has(origin))return null;return {"Access-Control-Allow-Origin":origin||"https://babycam.io","Access-Control-Allow-Headers":"authorization, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Max-Age":"86400",Vary:"Origin"};}
function json(req,data,status=200){const h=cors(req);if(!h)return new Response("Forbidden origin",{status:403});return Response.json(data,{status,headers:{...h,"Cache-Control":"no-store"}});}
async function optionalUser(req){
 const h=req.headers.get("authorization")||"";if(!h.toLowerCase().startsWith("bearer "))return null;
 const token=h.slice(7),parts=token.split(".");if(parts.length!==3)throw new Error("Invalid token");
 const header=JSON.parse(new TextDecoder().decode(decode(parts[0]))),payload=JSON.parse(new TextDecoder().decode(decode(parts[1])));
 if(!jwksCache||Date.now()-jwksCache.at>300000){const r=await fetch(process.env.NEON_AUTH_JWKS_URL);if(!r.ok)throw new Error("Unable to load authentication keys");jwksCache={at:Date.now(),keys:(await r.json()).keys||[]};}
 const jwk=jwksCache.keys.find(k=>k.kid===header.kid);if(!jwk)throw new Error("Unknown authentication key");
 const key=await crypto.subtle.importKey("jwk",jwk,{name:"Ed25519"},false,["verify"]);
 const valid=await crypto.subtle.verify("Ed25519",key,decode(parts[2]),enc.encode(parts[0]+"."+parts[1]));
 const issuer=new URL(process.env.NEON_AUTH_BASE_URL).origin,now=Math.floor(Date.now()/1000);
 if(!valid||payload.iss!==issuer||!payload.sub||!payload.exp||payload.exp<=now||(payload.nbf&&payload.nbf>now))throw new Error("Invalid or expired sign-in session");
 return {id:payload.sub,email:typeof payload.email==="string"?payload.email.toLowerCase():"",token};
}
async function api(path,user,method="GET",body){
 const base=process.env.NEON_DATA_API_URL.replace(/\/+$/,""),headers={"Content-Type":"application/json"};
 if(user?.token)headers.Authorization="Bearer "+user.token;
 const r=await fetch(base+"/"+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
 const text=await r.text();let data=null;try{data=text?JSON.parse(text):null;}catch{data=text;}
 if(!r.ok)throw new Error(typeof data==="object"?(data.message||data.details||data.hint||data.error||"Database request failed"):"Database request failed");
 return data;
}
const handler={async fetch(req){
 const h=cors(req);if(!h)return new Response("Forbidden origin",{status:403});if(req.method==="OPTIONS")return new Response(null,{status:204,headers:h});if(req.method!=="POST")return json(req,{error:"Method not allowed"},405);
 try{
  const body=await req.json().catch(()=>({})),roomKey=String(body.roomName||"").trim().slice(0,200),participantName=String(body.participantName||"Viewer").replace(/[\x00-\x1f\x7f]/g,"").slice(0,80)||"Viewer",isPublisher=body.isPublisher===true;
  if(!roomKey)return json(req,{error:"A room identifier is required"},400);
  let user;try{user=await optionalUser(req);}catch{return json(req,{error:"Invalid or expired sign-in session"},401);}
  let room=null,grantTag=null;
  if(!isPublisher){
   const grant=await api("rpc/get_room_for_viewer_token",user,"POST",{_token:roomKey});
   if(Array.isArray(grant)&&grant[0]){room={id:grant[0].room_id,room_name:grant[0].room_name,owner_id:null};grantTag=(grant[0].grant_type==="invitation"?"i_":"g_")+grant[0].grant_id;}
  }
  if(!room&&user){
   const filter= /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(roomKey)?"id=eq."+encodeURIComponent(roomKey):"room_name=eq."+encodeURIComponent(roomKey);
   const rows=await api("rooms?"+filter+"&select=id,room_name,owner_id&limit=1",user);room=rows?.[0]||null;
  }
  if(!room)return json(req,{error:"Camera room not found or viewer link is invalid"},404);
  if(isPublisher){
   if(!user||room.owner_id!==user.id)return json(req,{error:"Only the room owner can broadcast"},403);
  }else if(!grantTag){
   if(!user)return json(req,{error:"Use a valid viewer invitation or sign in"},403);
   const owner=room.owner_id===user.id;
   const shared=owner?[]:await api("shared_access?room_id=eq."+encodeURIComponent(room.id)+"&shared_with_email=eq."+encodeURIComponent(user.email)+"&is_active=eq.true&select=id&limit=1",user);
   if(!owner&&!shared?.length)return json(req,{error:"You do not have access to this camera"},403);
   if(!owner)grantTag="g_"+shared[0].id;
  }
  const apiKey=process.env.LIVEKIT_API_KEY,apiSecret=process.env.LIVEKIT_API_SECRET,livekitUrl=process.env.LIVEKIT_URL;
  if(!apiKey||!apiSecret||!livekitUrl)return json(req,{error:"LiveKit credentials are not configured on Neon yet."},503);
  const header=b64url(JSON.stringify({alg:"HS256",typ:"JWT"})),now=Math.floor(Date.now()/1000);
  const identity=isPublisher?user.id:grantTag?grantTag+"_"+crypto.randomUUID().slice(0,8):(user?.id||"viewer-"+crypto.randomUUID());
  const payload={iss:apiKey,sub:identity,name:participantName,nbf:now-5,exp:now+900,jti:crypto.randomUUID(),video:{room:room.room_name,roomJoin:true,canPublish:true,canSubscribe:true,canPublishData:isPublisher,...(isPublisher?{}:{canPublishSources:["microphone"]})}};
  const payloadB64=b64url(JSON.stringify(payload)),key=await crypto.subtle.importKey("raw",enc.encode(apiSecret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const signature=await crypto.subtle.sign("HMAC",key,enc.encode(header+"."+payloadB64));
  return json(req,{token:header+"."+payloadB64+"."+b64url(signature),url:livekitUrl,roomName:room.room_name,roomId:room.id,expiresIn:900});
 }catch(error){console.error("[NeonLiveKitToken]",error);return json(req,{error:"Unable to create a stream token"},500);}
}};
export default handler;
