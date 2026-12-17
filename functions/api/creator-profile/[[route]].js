const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"public, max-age=60","X-Content-Type-Options":"nosniff"}});

export async function onRequest({request,env}){
 if(request.method!=="GET")return json({error:"Method not allowed."},405);
 if(!env.AIR_SNATCHER_DB)return json({error:"Creator profile service is temporarily unavailable."},503);
 const id=String(new URL(request.url).searchParams.get("id")||"").trim();
 if(!/^[a-f0-9-]{36}$/i.test(id))return json({error:"A valid creator profile ID is required."},400);
 try{
  const db=env.AIR_SNATCHER_DB;
  const creator=await db.prepare("SELECT p.user_id,u.display_name,p.headline,p.bio,p.niche,p.portfolio_url,p.website_url,p.show_social_accounts,p.verification_status,COALESCE(w.total_earned,0) AS total_earned,(SELECT COUNT(*) FROM reward_submissions s WHERE s.user_id=p.user_id AND s.status='VALID') AS verified_tasks FROM creator_profiles p JOIN users u ON u.id=p.user_id LEFT JOIN coin_wallets w ON w.user_id=p.user_id WHERE p.user_id=? AND p.public_enabled=1 AND u.status='ACTIVE' AND u.role='USER' AND NOT EXISTS (SELECT 1 FROM staff_role_assignments sr WHERE sr.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM primary_admins pa WHERE pa.user_id=u.id)").bind(id).first();
  if(!creator)return json({error:"This creator has not published a public portfolio."},404);
  const accounts=Number(creator.show_social_accounts)===1?await db.prepare("SELECT provider,username,display_name,profile_url FROM social_accounts WHERE user_id=? AND provider IN ('youtube','facebook','instagram','twitch','bluesky','mastodon') ORDER BY connected_at DESC LIMIT 12").bind(id).all():{results:[]};
  return json({creator,accounts:accounts.results||[],generated_at:new Date().toISOString()});
 }catch{return json({error:"Creator portfolio could not be loaded right now."},500)}
}