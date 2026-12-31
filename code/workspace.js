/* Vevin Code browser workspace */
(()=>{
const $=id=>document.getElementById(id);
const el=(tag,txt)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;return n};
const key="vevin_code_workspace";
let data;try{data=JSON.parse(localStorage.getItem(key))||{files:{},original:{}}}catch{data={files:{},original:{}}}
let active=Object.keys(data.files)[0]||"", dirty=false;
const save=()=>{try{localStorage.setItem(key,JSON.stringify(data))}catch{alert("Browser storage is full.")}};
const panel=el("section");panel.id="code-workspace";panel.hidden=true;
panel.innerHTML='<header><strong>Workspace</strong><button id="cw-close">×</button></header><div class="cw-actions"><button id="cw-new">＋ File</button><button id="cw-import">Import</button><button id="cw-review">Changes</button><button id="cw-preview">Preview</button></div><div id="cw-files"></div><div id="cw-name"></div><textarea id="cw-editor" spellcheck="false" aria-label="Code editor"></textarea><div id="cw-diff" hidden></div><button id="cw-context">Attach workspace to AI</button><input id="cw-upload" type="file" multiple hidden>';
document.body.append(panel);
const style=el("style");style.textContent='#code-workspace{position:fixed;z-index:100;right:0;top:0;bottom:0;width:min(650px,100vw);background:#0b1416;color:#e7f5f4;border-left:1px solid #285054;padding:14px;display:flex;flex-direction:column;gap:10px;box-shadow:0 0 35px #0008}#code-workspace[hidden],#cw-diff[hidden]{display:none!important}#code-workspace header,#code-workspace .cw-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}#code-workspace header strong{flex:1}#code-workspace button{background:#17282b;color:#c5f8f6;border:1px solid #365257;border-radius:8px;padding:7px 12px}#cw-files{display:flex;gap:6px;flex-wrap:wrap;max-height:120px;overflow:auto}#cw-files button.active{border-color:#22d3d7}#cw-editor{flex:1;min-height:100px;resize:none;background:#101b1e;color:#e5f5f3;border:1px solid #365257;border-radius:8px;padding:12px;font:14px/1.5 monospace;white-space:pre;overflow:auto}#cw-diff{white-space:pre-wrap;overflow:auto;max-height:35%;font:13px monospace}#cw-name{color:#80d9d5;font-size:13px}';document.head.append(style);
function draw(){
 const names=Object.keys(data.files);if(!names.includes(active))active=names[0]||"";
 $("cw-files").replaceChildren(...names.map(name=>{const b=el("button",name);b.className=name===active?"active":"";b.onclick=()=>{active=name;draw()};return b}));
 $("cw-name").textContent=active||"Create or import a file to begin.";
 $("cw-editor").disabled=!active;$("cw-editor").value=active?data.files[active]:"";
}
function add(name,content){if(!name||name.includes("..")||name.startsWith("/"))return;if(Object.prototype.hasOwnProperty.call(data.files,name)&&!confirm("Replace "+name+"?"))return;data.files[name]=content;data.original[name]=content;active=name;save();draw()}
$("cw-new").onclick=()=>{const n=prompt("File name (e.g. index.html)");if(n)add(n.trim(),"")};
$("cw-import").onclick=()=>$("cw-upload").click();
$("cw-upload").onchange=async e=>{for(const f of e.target.files){if(f.size<=200000)add(f.name,await f.text());else alert(f.name+" is too large.")}e.target.value=""};
$("cw-editor").oninput=e=>{if(active){data.files[active]=e.target.value;save()}};
$("cw-close").onclick=()=>panel.hidden=true;
$("cw-review").onclick=()=>{const d=$("cw-diff");d.hidden=!d.hidden;d.textContent=Object.keys(data.files).filter(n=>data.files[n]!==data.original[n]).map(n=>n+"\n--- Original ---\n"+(data.original[n]||"(empty)")+"\n+++ Current +++\n"+data.files[n]).join("\n\n")||"No changed files."};
$("cw-preview").onclick=()=>{let html=data.files["index.html"]||data.files[active];if(!html){alert("Create index.html first.");return}html=html.replace(/<link[^>]*href=["']([^"']+\.css)["'][^>]*>/gi,(m,n)=>data.files[n]!==undefined?"<style>"+data.files[n].replace(/<\/style/gi,"<\\/style")+"</style>":m).replace(/<script[^>]*src=["']([^"']+\.js)["'][^>]*>\s*<\/script>/gi,(m,n)=>data.files[n]!==undefined?"<script>"+data.files[n].replace(/<\/script/gi,"<\\/script")+"</script>":m);showPreview(html)};
$("cw-context").onclick=()=>{for(const [name,content] of Object.entries(data.files)){if(!attachedFiles.some(f=>f.name===name))attachedFiles.push({name,content})}renderContext();$("file-name").textContent=attachedFiles.length+" files";$("file-chip").hidden=!attachedFiles.length;panel.hidden=true;$("prompt").focus()};
const open=el("button","▤ Workspace");open.type="button";open.className="side-link";open.onclick=()=>{panel.hidden=false;draw();$("sidebar").classList.remove("open")};document.querySelector(".side-nav").append(open);
draw();
})();