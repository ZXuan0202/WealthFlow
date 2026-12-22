/* WealthFlow — last settings tweak, then start the app.
   Must load last.
   Plain browser scripts sharing one global scope, loaded in order by index.html:
   core, screens, months, recurring, sync, auth, events, phone, main. No build step. */
'use strict';
// Optional example-data link is shown in Settings when the tracker is empty.
const originalSettings=renderSettings;
renderSettings=function(){const html=originalSettings();const isEmpty=!KINDS.some(k=>data[k].length);return isEmpty?html.replace('<h3>Data controls</h3>',`<h3>Data controls</h3><p>Want to explore the interface first?</p>${button(icon('sparkles')+' Load clearly labeled example records','load-sample','btn-ghost')}<div style="height:16px"></div>`):html;};
render();setInterval(()=>{const el=document.getElementById('live-clock');if(el)el.textContent=clockText();},15000);
if('serviceWorker'in navigator&&location.protocol!=='file:')window.addEventListener('load',()=>navigator.serviceWorker.register('./service-worker.js').catch(()=>{}));
if(location.hash.includes('access_token='))acceptAuthRedirect().then(done=>{if(!done){booting=false;render();}});
else if(auth?.access_token){syncStatus='pending';booting=!hasSavedRecords();render();resumeCloud();}
