/* WealthFlow — sign in, sign out, password reset, account deletion and cloud settings.
   Plain browser scripts sharing one global scope, loaded in order by index.html:
   core, screens, months, recurring, sync, auth, events, phone, main. No build step. */
'use strict';
function saveAuth(payload){
  if(!payload?.access_token||!payload?.user?.id)throw Error('Sign in response was incomplete.');
  const next={access_token:payload.access_token,refresh_token:payload.refresh_token,expires_at:Math.floor(Date.now()/1000)+Number(payload.expires_in||3600),user:{id:payload.user.id,email:payload.user.email}};
  if(auth?.user?.id!==next.user.id)changeIdentity(next);else auth=next;
  writeAuthStorage();
}
// A refresh token works once, so requests that need a new session share one refresh.
let refreshTask=null;
function refreshAuth(){
  if(refreshTask?.epoch===accountEpoch)return refreshTask.promise;
  const task={epoch:accountEpoch,promise:null};refreshTask=task;
  task.promise=renewSession().finally(()=>{if(refreshTask===task)refreshTask=null;});
  return task.promise;
}
async function renewSession(){
  if(!auth?.refresh_token)throw cloudError('Your session has expired. Sign in again.',0,{sessionEnded:true});
  const epoch=accountEpoch, id=auth.user.id, token=auth.refresh_token;
  const payload=await cloudFetch('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:token})},false);
  if(epoch!==accountEpoch||auth?.user?.id!==id||auth?.refresh_token!==token)throw Error('Session changed while refreshing.');
  if(payload.user?.id!==id)throw cloudError('Session identity changed. Sign in again.',0,{sessionEnded:true});
  saveAuth(payload);return auth;
}
async function signIn(values){
  if(!cloudReady())throw Error('The site owner has not configured cloud sign-in yet.');
  const signup=values.mode==='signup';
  if(signup&&String(values.password||'').length<8)throw Error('Choose a password with at least 8 characters.');
  rememberSession=values.remember==='on';
  const path=signup?'/auth/v1/signup?redirect_to='+encodeURIComponent(location.origin+location.pathname):'/auth/v1/token?grant_type=password';
  const reply=await cloudFetch(path,{method:'POST',body:JSON.stringify({email:values.email,password:values.password})});
  if(signup&&!reply.access_token){authMessage='Check your email to confirm your account, then return here and sign in. Check spam if needed.';render();return;}
  saveAuth(reply);authMessage='';closeModal();booting=true;render();
  await pullCloud(true);startRealtime();
  if(syncStatus==='synced')toast('Welcome! Your private workspace is ready.');
}
async function recoverPassword(){
  if(!cloudReady())throw Error('Cloud sign-in is not configured.');
  const email=prompt('Enter the email address for your WealthFlow account:');
  if(!email)return;
  await cloudFetch('/auth/v1/recover?redirect_to='+encodeURIComponent(location.origin+location.pathname),{method:'POST',body:JSON.stringify({email:email.trim()})});
  authMessage='If the account exists, a password reset email has been sent. Please check your inbox.';render();
}
async function acceptAuthRedirect(){
  const hash=new URLSearchParams(location.hash.replace(/^#/,''));
  if(!hash.has('access_token')||!hash.has('refresh_token'))return false;
  const token=hash.get('access_token');
  try{
    const user=await cloudFetch('/auth/v1/user',{headers:{Authorization:'Bearer '+token}});
    saveAuth({access_token:token,refresh_token:hash.get('refresh_token'),expires_in:Number(hash.get('expires_in')||3600),user});
    history.replaceState(null,'',location.pathname+location.search);
    if(hash.get('type')==='recovery'){
      const pwd=prompt('Enter your new password (at least 8 characters):');
      if(pwd&&pwd.length>=8){await cloudFetch('/auth/v1/user',{method:'PUT',body:JSON.stringify({password:pwd})});authMessage='Password updated.';}
    }
    booting=true;render();await pullCloud(true);startRealtime();return true;
  }catch(err){history.replaceState(null,'',location.pathname+location.search);authMessage='Email link could not be completed: '+(err.message||'Please sign in.');return false;}
}
function endLocalSession(message,signal=true){
  const oldId=userId();
  changeIdentity(null);
  clearCurrentCache(oldId);
  clearAuthStorage();localStorage.removeItem('wealthflow_last_cloud_user');
  booting=false;authMessage=message;syncStatus='local';view='overview';closeModal();render();
  if(signal&&oldId)localStorage.setItem(LOGOUT_EVENT,JSON.stringify({userId:oldId,nonce:uid()}));
}
// Settings -> Delete my account. Calls delete_my_account (account-deletion.sql), which
// removes the user's records, phone inbox and key, and sign-in account in one step.
async function deleteAccount(){
  if(!auth?.access_token||!cloudReady())throw Error('Sign in to delete your account.');
  if(!navigator.onLine)throw Error('You are offline. Connect to the internet to delete your account.');
  const email=auth.user?.email||'this account';
  if(!confirm(`Permanently delete ${email} and ALL of its data?\n\nThis removes every account, transaction, bill, goal and setting, plus any phone auto-log items and key, from the cloud and this device. It cannot be undone.`))return;
  const typed=prompt('To confirm, type DELETE in capital letters.');
  if(typed===null)return;
  if(typed.trim()!=='DELETE')return toast('Account not deleted. You need to type DELETE to confirm.');
  const epoch=accountEpoch;
  let result;
  try{result=await cloudFetch('/rest/v1/rpc/delete_my_account',{method:'POST',body:'{}'});}
  catch(err){
    if(/delete_my_account|PGRST202|schema cache/i.test(err.message||''))throw Error('Account deletion is not set up yet. The site owner needs to run account-deletion.sql in Supabase.');
    throw Error('Your account was not deleted: '+(err.message||'please try again.'));
  }
  if(epoch!==accountEpoch)return;
  if(!result||result.deleted!==true)throw Error('Your account was not deleted. Please try again.');
  // The server removed everything; drop unsynced changes and this device's cache too.
  ops=[];
  endLocalSession('Your account and all of its data have been deleted.');
  toast('Account deleted.');
}
async function signOut(){
  if(ops.length)return toast('There are unsynced entries. Reconnect and sync before signing out.');
  if(!confirm('Sign out on this device? Your cloud records remain saved.'))return;
  const session=auth;
  // Wipe the visible dashboard and browser session even if network logout fails.
  endLocalSession('Signed out. Your cloud records remain in your account.');
  if(!session?.access_token)return;
  try{
    const res=await fetch(cloudUrl()+'/auth/v1/logout?scope=local',{
      method:'POST',headers:{apikey:config.key,Authorization:'Bearer '+session.access_token}
    });
    if(!res.ok)throw Error('Supabase sign-out was not confirmed ('+res.status+').');
    toast('Signed out of this device and Supabase session.');
  }catch{
    toast('Signed out on this device. Server logout could not be confirmed; reconnect and review your sessions if needed.');
  }
}
// Other tabs on the same browser origin must not retain a signed-out user's dashboard.
window.addEventListener('storage',event=>{
  if(event.key!==LOGOUT_EVENT||!event.newValue||!userId())return;
  try{const msg=JSON.parse(event.newValue);if(msg.userId===userId())endLocalSession('Signed out in another browser tab.',false);}catch{}
});
function setConfig(values){if(sharedConfigured)throw Error('This shared website is already configured by its owner.');let url=values.url.trim().replace(/\/+$/,'');if(!/^https:\/\/.+/.test(url))throw Error('Use a full HTTPS Supabase project URL.');if(/service_role|sb_secret_/i.test(values.key))throw Error('Never use a secret or service_role key in a website.');if(!values.key.trim())throw Error('Enter your public Supabase key.');if(auth?.access_token)throw Error('Sign out before switching your Supabase project.');config={url,key:values.key.trim()};localStorage.setItem(CONFIG_KEY,JSON.stringify(config));closeModal();openModal('auth');toast('Cloud project saved on this device.');}
