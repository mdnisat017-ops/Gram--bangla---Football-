const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),{Server}=require('socket.io');
const DIR=process.env.DATA_DIR||__dirname,DB=path.join(DIR,'db.json');
const db=fs.existsSync(DB)?JSON.parse(fs.readFileSync(DB)):{users:{},sessions:{},matches:[]};
const save=()=>{fs.writeFileSync(DB+'.tmp',JSON.stringify(db));fs.renameSync(DB+'.tmp',DB)};
const hash=(p,s)=>crypto.scryptSync(p,s,32).toString('hex');
const who=t=>typeof t==='string'&&Object.hasOwn(db.sessions,t)?db.sessions[t]:null;
const FILES={'/':[path.join(__dirname,'public/index.html'),'text/html; charset=utf-8'],
'/three.js':[path.join(__dirname,'node_modules/three/build/three.module.js'),'text/javascript']};
const tries=new Map();setInterval(()=>tries.clear(),60000);
const server=http.createServer((req,res)=>{
 const send=(c,o)=>{res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
 const url=req.url.split('?')[0];
 if(FILES[url]){res.writeHead(200,{'Content-Type':FILES[url][1]});return fs.createReadStream(FILES[url][0]).pipe(res)}
 const me=who(req.headers.authorization);
 if(url==='/api/board')return send(200,Object.entries(db.users).map(([name,u])=>({name,wins:u.wins,played:u.played,goals:u.goals})).sort((a,b)=>b.wins-a.wins||b.goals-a.goals).slice(0,20));
 if(url==='/api/me'){if(!me)return send(401,{error:'Log in again'});const{wins,played,goals}=db.users[me];
  return send(200,{name:me,wins,played,goals,history:db.matches.filter(m=>m.players.includes(me)).slice(-10).reverse()})}
 if(req.method!=='POST'||!['/api/login','/api/register'].includes(url))return send(404,{error:'Not found'});
 const ip=req.socket.remoteAddress+(req.headers['x-forwarded-for']||'');tries.set(ip,(tries.get(ip)||0)+1);
 if(tries.get(ip)>15)return send(429,{error:'Too many tries. Wait a minute.'});
 let body='';req.on('data',d=>{body+=d;if(body.length>2000)req.destroy()});
 req.on('end',()=>{try{
  const{name,password}=JSON.parse(body);
  if(!/^[A-Za-z0-9_]{3,16}$/.test(name)||typeof password!=='string'||password.length<6||password.length>100)return send(400,{error:'Name: 3-16 letters or numbers. Password: 6+ characters.'});
  let u=Object.hasOwn(db.users,name)?db.users[name]:null;
  if(url==='/api/register'){if(u||name in {})return send(400,{error:'That name is taken'});
   const salt=crypto.randomBytes(16).toString('hex');db.users[name]={salt,hash:hash(password,salt),wins:0,played:0,goals:0}}
  else if(!u||!crypto.timingSafeEqual(Buffer.from(u.hash),Buffer.from(hash(password,u.salt))))return send(400,{error:'Wrong name or password'});
  const token=crypto.randomBytes(24).toString('hex');db.sessions[token]=name;save();send(200,{token,name})
 }catch{send(400,{error:'Bad request'})}})});

const io=new Server(server),rooms=new Map(),DT=1/30,clamp=(v,a)=>Math.max(-a,Math.min(a,+v||0));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const count=(r,t)=>r.players.filter(p=>p.team===t).length;
function spot(p,i){const s=p.team?1:-1,f=[[28,0],[18,-8],[18,8],[7,-5],[4,3]][i];Object.assign(p,{x:s*f[0],z:f[1],vx:0,vz:0,dx:-s,dz:0,role:i})}
function add(r,name,sid,bot){const team=count(r,0)<=count(r,1)?0:1;
 const p={name,sid,bot,team,input:{x:0,z:0},stam:1,cd:0};
 const used=r.players.filter(q=>q.team===team).map(q=>q.role);spot(p,[0,1,2,3,4].find(i=>!used.includes(i)));r.players.push(p);return p}
function kickoff(r){r.players.forEach(p=>spot(p,p.role));r.ball={x:0,z:0,vx:0,vz:0};r.owner=null}
function make(mode){let code;do code=crypto.randomBytes(3).toString('hex').toUpperCase();while(rooms.has(code));
 const r={code,mode,players:[],score:[0,0],time:180,state:'lobby',wait:0};kickoff(r);rooms.set(code,r);return r}
function start(r){r.state='play';r.score=[0,0];r.time=180;kickoff(r)}
function kick(r,p,dx,dz,power){const l=Math.hypot(dx,dz)||1;r.owner=null;p.cd=.4;Object.assign(r.ball,{vx:dx/l*power,vz:dz/l*power})}
function act(r,p,a){if(r.state!=='play'||p.cd>0)return;const goal=p.team?-30:30;
 if(a==='tackle'){const o=r.owner;p.cd=.8;p.x+=p.dx;p.z+=p.dz;if(o&&o.team!==p.team&&dist(p,o)<2.5){o.cd=1;r.owner=p;r.last=p}return}
 if(r.owner!==p)return;
 if(a==='shoot')kick(r,p,goal-p.x,p.input.z*6-p.z+(Math.random()-.5)*3,32);
 if(a==='pass'){let best,score=-9;for(const q of r.players)if(q!==p&&q.team===p.team){const d=dist(p,q)||1,s=((q.x-p.x)*p.dx+(q.z-p.z)*p.dz)/d-d/80;if(s>score){score=s;best=q}}
  best?kick(r,p,best.x-p.x,best.z-p.z,Math.min(28,10+dist(p,best)*.8)):kick(r,p,p.dx,p.dz,20)}}
function think(r,p){const b=r.ball,s=p.team?-1:1,goal=30*s;let tx,tz;
 const near=r.players.filter(q=>q.team===p.team&&q.role).sort((a,c)=>dist(a,b)-dist(c,b))[0];
 if(r.owner===p){tx=goal;tz=p.z*.5;if(Math.abs(goal-p.x)<14||!p.role)act(r,p,'shoot');else if(Math.random()<.012)act(r,p,'pass')}
 else if(!p.role){tx=-goal*.93;tz=clamp(b.z,4.5);if(dist(p,b)<6){tx=b.x;tz=b.z}}
 else if(p===near){tx=b.x;tz=b.z;if(r.owner&&r.owner.team!==p.team&&dist(p,r.owner)<2&&Math.random()<.04)act(r,p,'tackle')}
 else{tx=clamp(b.x+s*(p.role>2?9:-9),26);tz=(p.role%2?-9:9)+b.z*.2}
 const dx=tx-p.x,dz=tz-p.z,l=Math.hypot(dx,dz);p.input=l>.5?{x:dx/l*.85,z:dz/l*.85}:{x:0,z:0}}
function finish(r){r.state='over';r.wait=10;
 if((r.mode!=='friends'&&r.mode!=='quick')||!count(r,0)||!count(r,1))return;
 const win=r.score[0]===r.score[1]?-1:r.score[0]>r.score[1]?0:1;
 for(const p of r.players){const u=db.users[p.name];u.played++;if(p.team===win)u.wins++}
 db.matches.push({at:Date.now(),score:r.score.join('-'),players:r.players.map(p=>p.name)});db.matches=db.matches.slice(-500);save()}
function step(r){
 if(r.state==='lobby'){if(r.mode==='quick'){if(r.players.length<2)r.wait=20;else if((r.wait-=DT)<=0||r.players.length===10)start(r)}return}
 if(r.state==='goal'){if((r.wait-=DT)<=0){r.state='play';kickoff(r)}return}
 if(r.state==='over'){if((r.wait-=DT)<=0){r.state='lobby';r.wait=20}return}
 if(r.mode!=='practice'&&(r.time-=DT)<=0)return finish(r);
 const b=r.ball;
 for(const p of r.players){p.cd-=DT;if(p.bot)think(r,p);
  const{x,z,s}=p.input,moving=x||z,run=s&&p.stam>0&&moving;p.stam=Math.max(0,Math.min(1,p.stam+(run?-DT/4:DT/8)));
  const v=(run?12:8)*(r.owner===p?.88:1);p.vx=x*v;p.vz=z*v;p.x=clamp(p.x+p.vx*DT,31);p.z=clamp(p.z+p.vz*DT,21);
  if(moving){const l=Math.hypot(x,z);p.dx=x/l;p.dz=z/l}}
 if(!r.owner){const p=r.players.filter(p=>p.cd<=0&&dist(p,b)<(!p.role&&Math.abs(p.x)>21?2.2:1.3)).sort((a,c)=>dist(a,b)-dist(c,b))[0];if(p){r.owner=r.last=p}}
 const o=r.owner;
 if(o){b.x=o.x+o.dx*1.1;b.z=o.z+o.dz*1.1;b.vx=b.vz=0}else{b.x+=b.vx*DT;b.z+=b.vz*DT;b.vx*=.975;b.vz*=.975}
 if(Math.abs(b.z)>20){b.z=clamp(b.z,20);b.vz*=-.7;r.owner=null}
 if(Math.abs(b.x)>30){
  if(Math.abs(b.z)<5){const t=b.x>0?0:1;r.score[t]++;r.state='goal';r.wait=3;r.owner=null;
   const p=r.last;r.scorer=p?p.name:'';if(p&&!p.bot&&p.team===t&&(r.mode==='friends'||r.mode==='quick')&&count(r,1-t))db.users[p.name].goals++}
  else{b.x=clamp(b.x,30);b.vx*=-.7;r.owner=null}}}
const n=v=>Math.round(v*100)/100;
function snap(r){return{code:r.code,mode:r.mode,state:r.state,score:r.score,time:Math.ceil(r.time),wait:Math.ceil(r.wait),scorer:r.scorer,ball:[n(r.ball.x),n(r.ball.z)],host:r.players[0]?.name,
 players:r.players.map(p=>({name:p.name,team:p.team,bot:p.bot,x:n(p.x),z:n(p.z),dx:n(p.dx),dz:n(p.dz),stam:n(p.stam),ball:r.owner===p}))}}
let tick=0;setInterval(()=>{tick++;for(const r of rooms.values()){
 r.players=r.players.filter(p=>p.bot||p.sid||Date.now()-p.gone<30000);
 if(!r.players.some(p=>!p.bot)){rooms.delete(r.code);continue}
 if(r.owner&&!r.players.includes(r.owner))r.owner=null;
 step(r);if(tick%2===0)io.to(r.code).emit('state',snap(r))}},1000*DT);
io.use((s,next)=>{s.user=who(s.handshake.auth.token);next(s.user?undefined:new Error('auth'))});
io.on('connection',s=>{let room,me;
 const find=()=>{for(const r of rooms.values()){const p=r.players.find(p=>p.name===s.user);if(p)return[r,p]}};
 const enter=(r,p)=>{room=r;me=p;p.sid=s.id;s.join(r.code);s.emit('joined',r.code)};
 const leave=()=>{if(!room)return;s.leave(room.code);room.players=room.players.filter(p=>p!==me);room=me=null};
 const old=find();if(old)enter(...old);
 s.on('play',(mode,code)=>{leave();const prev=find();if(prev){prev[0].players=prev[0].players.filter(p=>p!==prev[1])}
  let r;
  if(mode==='join'){r=rooms.get(String(code).trim().toUpperCase());if(!r||!['friends','quick'].includes(r.mode))return s.emit('oops','No room with that code')}
  else if(mode==='quick')r=[...rooms.values()].find(r=>r.mode==='quick'&&r.players.length<10)||make('quick');
  else if(['friends','ai','practice'].includes(mode))r=make(mode);else return;
  if(r.players.length>=10)return s.emit('oops','That room is full');
  enter(r,add(r,s.user,s.id));
  if(mode==='ai')for(let i=1;i<10;i++)add(r,'Bot '+i,null,true);
  if(mode==='ai'||mode==='practice')start(r)});
 s.on('team',()=>{if(room?.state==='lobby'&&count(room,1-me.team)<5){const t=1-me.team;const used=room.players.filter(p=>p.team===t).map(p=>p.role);me.team=t;spot(me,[0,1,2,3,4].find(i=>!used.includes(i)))}});
 s.on('start',()=>{if(room?.mode==='friends'&&room.state==='lobby'&&room.players[0]===me&&count(room,0)&&count(room,1))start(room)});
 s.on('in',i=>{if(me&&i){let x=clamp(i.x,1),z=clamp(i.z,1);const l=Math.max(1,Math.hypot(x,z));me.input={x:x/l,z:z/l,s:!!i.s}}});
 s.on('act',a=>{if(me&&['pass','shoot','tackle'].includes(a))act(room,me,a)});
 s.on('leave',leave);
 s.on('disconnect',()=>{if(me&&me.sid===s.id){me.sid=null;me.gone=Date.now();me.input={x:0,z:0}}})});
server.listen(process.env.PORT||3000,()=>console.log('Running on port '+(process.env.PORT||3000)));
