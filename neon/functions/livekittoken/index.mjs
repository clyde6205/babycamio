import { neon } from "@neondatabase/serverless";
import { createRemoteJWKSet, jwtVerify } from "jose";

const sql = neon(process.env.DATABASE_URL);
const jwks = createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL));
const issuer = new URL(process.env.NEON_AUTH_BASE_URL).origin;
const allowedOrigins = new Set(["https://babycam.io","https://www.babycam.io","https://babycamio-staging-git-neon-1c6a1b-clydeusazohomailcoms-projects.vercel.app"]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN_TTL_SECONDS = 15 * 60;
const cleanText = (value,maxLength) => Array.from(String(value ?? "")).filter(ch=>{const n=ch.charCodeAt(0);return n>31&&n!==127;}).join("").trim().slice(0,maxLength);
const base64Url = bytes => Buffer.from(bytes).toString("base64url");
const base64UrlText = value => base64Url(new TextEncoder().encode(value));
function cors(request){const origin=request.headers.get("origin")||"";if(origin&&!allowedOrigins.has(origin))return null;return {"Access-Control-Allow-Origin":origin||"https://babycam.io","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"authorization, content-type","Access-Control-Max-Age":"86400",Vary:"Origin"};}
function json(request,data,status=200){const headers=cors(request);if(!headers)return new Response("Forbidden origin",{status:403});return Response.json(data,{status,headers:{...headers,"Cache-Control":"no-store"}});}
async function optionalUser(request){const h=request.headers.get("authorization")||"";if(!h.toLowerCase().startsWith("bearer "))return {id:null,email:null};const {payload}=await jwtVerify(h.slice(7),jwks,{issuer});return {id:typeof payload.sub==="string"?payload.sub:null,email:typeof payload.email==="string"?payload.email.toLowerCase():null};}
async function roomById(id){const rows=await sql`SELECT id,room_name,owner_id FROM public.rooms WHERE id=${id}::uuid LIMIT 1`;return rows[0]||null;}
async function sharedGrant(roomId,email){if(!email)return [];return await sql`SELECT id FROM public.shared_access WHERE room_id=${roomId}::uuid AND shared_with_email=${email} AND is_active=true LIMIT 1`;}
const handler={async fetch(request){
 const headers=cors(request);if(!headers)return new Response("Forbidden origin",{status:403});
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(request.method!=="POST")return json(request,{error:"Method not allowed"},405);
 try{
  const body=await request.json().catch(()=>({}));
  const roomKey=cleanText(body.roomName,200),participantName=cleanText(body.participantName,80)||"Viewer",isPublisher=body.isPublisher===true;
  if(!roomKey)return json(request,{error:"A room identifier is required"},400);
  let user;try{user=await optionalUser(request);}catch{return json(request,{error:"Invalid or expired sign-in session"},401);}
  let room=null,grantTag=null;
  if(isPublisher){
   if(!user.id)return json(request,{error:"Only the room owner can broadcast"},403);
   const rows=await sql`SELECT id,room_name,owner_id FROM public.rooms WHERE room_name=${roomKey} LIMIT 1`;room=rows[0]||null;
   if(!room)return json(request,{error:"Camera room not found"},404);
   if(room.owner_id!==user.id)return json(request,{error:"Only the room owner can broadcast"},403);
  }else if(UUID_PATTERN.test(roomKey)){
   const grants=await sql`SELECT id,room_id FROM public.shared_access WHERE access_code=${roomKey} AND is_active=true LIMIT 1`;
   if(grants[0]?.room_id){room=await roomById(grants[0].room_id);if(!room)return json(request,{error:"Viewer link is invalid"},404);grantTag=`g_${grants[0].id}`;}
   else{room=await roomById(roomKey);if(!room)return json(request,{error:"Viewer link is invalid"},404);const owner=user.id===room.owner_id;const grantsForUser=await sharedGrant(room.id,user.email);if(!owner&&!grantsForUser.length)return json(request,{error:"Viewer link is invalid or has been revoked"},403);if(!owner)grantTag=`g_${grantsForUser[0].id}`;}
  }else if(/^[0-9a-f]{48}$/i.test(roomKey)){
   const invitations=await sql`SELECT id,room_id FROM public.camera_invitations WHERE token=${roomKey} AND revoked_at IS NULL AND expires_at>now() LIMIT 1`;
   if(!invitations[0])return json(request,{error:"Invitation is invalid or has expired"},403);
   room=await roomById(invitations[0].room_id);if(!room)return json(request,{error:"Camera room not found"},404);grantTag=`i_${invitations[0].id}`;
  }else if(user.id){
   const rows=await sql`SELECT id,room_name,owner_id FROM public.rooms WHERE room_name=${roomKey} LIMIT 1`;room=rows[0]||null;
   if(!room)return json(request,{error:"Camera room not found"},404);
   const owner=room.owner_id===user.id,grantsForUser=await sharedGrant(room.id,user.email);
   if(!owner&&!grantsForUser.length)return json(request,{error:"You do not have access to this camera"},403);
   if(!owner)grantTag=`g_${grantsForUser[0].id}`;
  }else return json(request,{error:"Use a current viewer link from the camera owner"},403);
  const apiKey=process.env.LIVEKIT_API_KEY,apiSecret=process.env.LIVEKIT_API_SECRET,livekitUrl=process.env.LIVEKIT_URL;
  if(!apiKey||!apiSecret||!livekitUrl)return json(request,{error:"LiveKit is not configured on the independent Neon backend. Add LIVEKIT_API_KEY, LIVEKIT_API_SECRET, and LIVEKIT_URL to the Neon Function secrets."},503);
  const header=base64UrlText(JSON.stringify({alg:"HS256",typ:"JWT"})),now=Math.floor(Date.now()/1000);
  const identity=isPublisher?user.id:grantTag?`${grantTag}_${crypto.randomUUID().slice(0,8)}`:user.id??`viewer-${crypto.randomUUID()}`;
  const payload={iss:apiKey,sub:identity,name:participantName,nbf:now-5,exp:now+TOKEN_TTL_SECONDS,jti:crypto.randomUUID(),video:{room:room.room_name,roomJoin:true,canPublish:true,canSubscribe:true,canPublishData:isPublisher,...(isPublisher?{}:{canPublishSources:["microphone"]})}};
  const payloadB64=base64UrlText(JSON.stringify(payload)),key=await crypto.subtle.importKey("raw",new TextEncoder().encode(apiSecret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const signature=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(`${header}.${payloadB64}`));
  return json(request,{token:`${header}.${payloadB64}.${base64Url(new Uint8Array(signature))}`,url:livekitUrl,roomName:room.room_name,roomId:room.id,expiresIn:TOKEN_TTL_SECONDS});
 }catch(error){console.error("[LiveKitToken] Error:",error);return json(request,{error:"Unable to create a stream token"},500);}
}};
export default handler;
