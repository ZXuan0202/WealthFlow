// Loads the browser app (wealthflow-app/js/*.js, in index.html order) as one
// function body, so a test can inject code just before the app starts.
const fs=require('node:fs');
const path=require('node:path');
const dir=path.join(__dirname,'../wealthflow-app');
const html=fs.readFileSync(path.join(dir,'index.html'),'utf8');
const files=[...html.matchAll(/<script src="(js\/[a-z-]+\.js)"/g)].map(m=>m[1]);
if(!files.length)throw Error('index.html lists no js/ files');
const source='(() => {\n'+files.map(f=>fs.readFileSync(path.join(dir,f),'utf8')).join('\n')+'\n})();';
const marker='\nrender();setInterval(';
if(source.split(marker).length!==2)throw Error('The harness must intercept the single app bootstrap.');
// Returns the app source with `code` run just before the bootstrap.
const withHook=code=>source.replace(marker,'\n'+code+marker);
module.exports={files,source,withHook};
