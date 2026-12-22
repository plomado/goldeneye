"use strict";
// Bundle the fixture as a single offline file with hash-pinned local assets.
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const read=f=>fs.readFileSync(path.join(__dirname,"..","Rail",f),"utf8").replace(/\r\n/g,"\n");
const hash=s=>"'sha256-"+crypto.createHash("sha256").update(s).digest("base64")+"'";
const hashes=[];
let page=read("index.html").replace(/<script src="([^"]+)"><\/script>/g,(_,name)=>{
  const code=read(name);hashes.push(hash(code));return "<script>"+code+"</script>";
});
const css=read("rail.css");
page=page.replace('<link rel="stylesheet" href="rail.css">',()=>"<style>"+css+"</style>")
  .replace("style-src 'self'","style-src "+hash(css)).replace("script-src 'self'","script-src "+hashes.join(" "));
fs.writeFileSync(process.argv[2]||"GoldenEye-Demo.html",page);
