const clean=s=>String(s??"").normalize("NFKC").toLowerCase().replace(/[’']/g,"").replace(/[^\p{L}\p{N}]+/gu," ").trim();
const cultural=[
 ["Church Culture",/\b(church|pastor|preach|sermon|choir|praise|amen|hallelujah|usher|gospel|bishop|saints|worship)\b/],
 ["Sports Culture",/\b(basketball|football|nba|nfl|sports|game|dunk|touchdown|team|athlete)\b/],
 ["Musician Culture",/\b(drummer|musician|organist|keyboard|key change|guitar|bass|band|music)\b/],
 ["Family Culture",/\b(mama|mom|auntie|uncle|grandma|family|cookout|cousin)\b/],
 ["Black Excellence",/\b(graduation|graduate|achievement|black excellence|award|promotion)\b/],
 ["Black Comedy",/\b(comedy|comedian|joke|hilarious|lmao|im weak|laugh)\b/]
];
const expressions=[
 ["Skepticism",/\b(side eye|sideeye|skeptical|sus|you sure|not convinced|math aint mathing|make it make sense|looking over glasses)\b/,["side eye","you sure","make it make sense","the math ain't mathing"]],
 ["Disbelief",/\b(hold up|wait a minute|hold on|no way|deadpan|hands on head|disbelief|say that again)\b/,["hold up","wait a minute","no way","say that again"]],
 ["Laughter",/\b(laugh|laughing|lmao|im weak|hilarious|funny|cackle)\b/,["I'm weak","lmao","that is hilarious"]],
 ["Celebration",/\b(praise|praise break|won|victory|celebration|hallelujah|breakthrough|high five)\b/,["we made it","celebration","victory"]],
 ["Agreement",/\b(amen|preach|exactly|facts|agree|nodding)\b/,["amen","you better preach","exactly"]],
 ["Surprise",/\b(shock|shocked|surprise|gasp|plot twist)\b/,["what just happened","plot twist","shocked"]],
 ["Knowing",/\b(smirk|mischievous|knowing|i told you|petty|tea)\b/,["I told you","here we go","knowing"]],
 ["Pride",/\b(proud|graduation|achievement|black excellence)\b/,["proud","black excellence","earned it"]]
];
export function suggestMetadata(input,chosen=""){
 const basename=String(input??"").replace(/\.[a-z0-9]{2,5}$/i,"").replace(/[_-]+/g," ").trim().slice(0,120);
 const n=clean(basename),generic=!n||/^(img|dsc|pxl|screenshot|video|clip|image|photo|reaction|meme|gif|snap|untitled|mvimg|download|received|whatsapp)( \d+| \d{4} \d{2} \d{2}| \d{1,8})*$/.test(n)||/^[a-f0-9 ]{16,}$/.test(n)||/^\d+( \d+)*$/.test(n);
 const cue=expressions.find(x=>x[1].test(n)),culture=chosen||cultural.find(x=>x[1].test(n))?.[0]||"Everyday";
 const words=n.split(" ").filter(x=>x.length>2&&!/^\d+$/.test(x)).slice(0,8);
 return {title:basename||"Untitled reaction",collection:culture,emotion:cue?.[0]||"Other",tags:generic?["needs tags"]:[...new Set([n,...(cue?.[2]||[]),...words])].filter(Boolean).slice(0,15),needsReview:generic||!cue,method:"filename/phrase suggestions; not visual recognition"};
}
export function safeNomination(raw){
 try{const u=new URL(String(raw??"").trim());if(u.protocol!=="https:"||u.username||u.password||u.port||!u.hostname.includes(".")||/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname)||u.hostname.startsWith("["))return null;u.hash="";for(const k of [...u.searchParams.keys()])if(/^utm_|^(fbclid|gclid|igsh)$/i.test(k))u.searchParams.delete(k);return u.href.length<=2048?u.href:null}catch{return null}
}
export function cueScore(asset,text,context="",collection=""){
 if(asset.status!=="approved"||asset.rights!=="creator confirmed")return 0;return tagScore(asset,text,context,collection);
}
export function tagScore(asset,text,context="",collection=""){
 if(collection&&asset.collection!==collection)return 0;
 const n=clean(text+" "+context),tags=(asset.tags??[]).map(clean).filter(t=>t!=="needs tags"&&t.length>2);if(!n)return 0;
 const exact=tags.filter(t=>(" "+n+" ").includes(" "+t+" "));
 const tokens=new Set(n.split(" ").filter(t=>t.length>2)),meta=new Set(clean([asset.title,asset.emotion,asset.collection,...tags].join(" ")).split(" "));
 const overlap=[...tokens].filter(t=>meta.has(t));
 return Math.min(99,(exact.length?exact.reduce((sum,t)=>sum+(t.includes(" ")?25:9),0):0)+overlap.length*3);
}
export function fileMime(file){
 const ext=String(file?.name??"").split(".").pop().toLowerCase(),mapping={jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",gif:"image/gif",mp4:"video/mp4"};
 const expected=mapping[ext];if(!expected)return null;return !file.type||file.type==="application/octet-stream"||file.type===expected?expected:null;
}
