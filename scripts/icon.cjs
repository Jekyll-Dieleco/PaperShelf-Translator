const {Resvg}=require('@resvg/resvg-js');
const fs=require('node:fs');
const svg=fs.readFileSync('assets/PaperShelf.svg');
const sizes=[16,20,24,32,40,48,64,96,128,256];
const header=Buffer.alloc(6+16*sizes.length);
header.writeUInt16LE(1,2);header.writeUInt16LE(sizes.length,4);
let offset=header.length;
const chunks=sizes.map((n,i)=>{
  const p=new Resvg(svg,{fitTo:{mode:'width',value:n}}).render().asPng();
  const start=6+16*i;
  header[start]=header[start+1]=n&255;
  header.writeUInt16LE(1,start+4);header.writeUInt16LE(32,start+6);
  header.writeUInt32LE(p.length,start+8);header.writeUInt32LE(offset,start+12);
  offset+=p.length;return p;
});
fs.writeFileSync('assets/PaperShelf.ico',Buffer.concat([header,...chunks]));
fs.writeFileSync('assets/PaperShelf.png',chunks.at(-1));
for (const size of [16,32,48,128]) fs.writeFileSync('chrome/icon'+size+'.png',chunks[sizes.indexOf(size)]);
