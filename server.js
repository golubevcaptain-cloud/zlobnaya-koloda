const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const QRCode = require("qrcode");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static("public"));

const starters = [
  "самый нелепый супергерой",
  "провальный стартап",
  "новая услуга от ЖКХ",
  "причина опоздания на работу",
  "секретный ингредиент борща",
  "худший подарок",
  "неожиданный предмет в холодильнике",
  "новый вид спорта",
  "главный страх кота",
  "сомнительный лайфхак",
  "название инди-группы",
  "самая странная профессия",
  "план по захвату мира",
  "неудачный тост",
  "причина вызвать экзорциста",
  "новый закон",
  "запрещённый аттракцион",
  "свидание мечты наоборот",
  "то, что нельзя говорить на собеседовании",
  "последняя мысль перед дедлайном",
  "самый странный пункт в резюме",
  "новая причина для развода",
  "секретный ингредиент успеха",
  "главная достопримечательность Самары",
  "самое бесполезное изобретение",
  "новая дисциплина на Олимпиаде",
  "то, что скрывает сосед",
  "идеальный способ испортить отпуск",
  "самая подозрительная доставка",
  "новый тариф мобильного оператора"
];
const endings = [
  "на минималках",
  "после трёх бессонных ночей",
  "с запахом укропа",
  "в исполнении чиновника",
  "но только по праздникам",
  "за полную стоимость",
  "когда мама рядом",
  "в мире, где всё наоборот",
  "с очень серьёзным лицом",
  "и это ещё лучший вариант",
  "под одобрительный лай собак",
  "в кредит",
  "с неожиданным финалом",
  "по совету бывшего",
  "в стиле дорогого кино",
  "на глазах у всей страны",
  "с гарантией до первого использования",
  "но об этом нельзя рассказывать детям",
  "в обмен на три пачки гречки",
  "по документам всё законно"
];
const black = [
  "Что окончательно испортило этот прекрасный день?",
  "На что теперь придётся копить всю жизнь?",
  "Что обнаружили в кармане у главного подозреваемого?",
  "Какой слоган лучше всего описывает эту катастрофу?",
  "Что точно не стоит приносить на семейный ужин?",
  "Из-за чего пришлось эвакуировать весь район?",
  "Что скрывается за дверью с надписью «не открывать»?",
  "Как теперь называется этот провальный проект?",
  "Что стало причиной внезапного увольнения?",
  "Какое новое правило придумали для выживания?"
];const white = Array.from({length:600}, (_,i) => `${starters[i % starters.length]} ${endings[Math.floor(i/starters.length)]}`);, (_,i) => `${starters[i % starters.length]} ${endings[Math.floor(i/starters.length)]}`);

const rooms = new Map();
const code = () => String(Math.floor(1000 + Math.random()*9000));
function pub(room) {
  return { code:room.code, round:room.round, phase:room.phase, maxRounds:15,
    players:[...room.players.values()].map(p=>({id:p.id,name:p.name,score:p.score,connected:p.connected})),
    judge:room.judge, prompt:room.prompt, submissions:room.submissions.map(s=>({id:s.id,text:s.text, count:s.cards.length})),
    votes:Object.keys(room.votes).length, winner:room.winner, double:[5,10,15].includes(room.round) };
}
function emit(room) { io.to(room.code).emit("state",pub(room)); }
function refill(room,p) {
  while(p.hand.length<7 && room.deck.length) p.hand.push(room.deck.pop());
}
function makeRoom(host) {
  let c; do { c=code(); } while(rooms.has(c));
  const deck=[...white].sort(()=>Math.random()-.5);
  const room={code:c,host,players:new Map(),round:0,phase:"lobby",deck,
    judge:null,prompt:"",submissions:[],votes:{},winner:null};
  rooms.set(c,room); return room;
}
io.on("connection", socket => {
  socket.on("createRoom", async (_, cb) => {
    const room=makeRoom(socket.id); socket.join(room.code);
    const url=(process.env.RENDER_EXTERNAL_URL || `http://localhost:${process.env.PORT||3000}`).replace(/\/$/,"");
    cb({code:room.code, url:`${url}/?room=${room.code}`, qr:await QRCode.toDataURL(`${url}/?room=${room.code}`)});
    emit(room);
  });
  socket.on("joinRoom", ({code,name}, cb) => {
    const room=rooms.get(String(code||"").trim());
    if(!room) return cb({error:"Комната не найдена"});
    if(room.phase!=="lobby") return cb({error:"Игра уже началась"});
    name=String(name||"").trim().slice(0,18);
    if(!name) return cb({error:"Введи ник"});
    if([...room.players.values()].some(p=>p.name.toLowerCase()===name.toLowerCase())) return cb({error:"Такой ник уже занят"});
    if(room.players.size>=7) return cb({error:"В комнате уже 7 игроков"});
    const p={id:socket.id,name,score:0,hand:[],usedReplace:false,connected:true};
    for(let i=0;i<7;i++) p.hand.push(room.deck.pop());
    room.players.set(socket.id,p); socket.join(room.code);
    cb({ok:true,hand:p.hand}); emit(room);
  });
  socket.on("startGame", ({code}, cb) => {
    const room=rooms.get(code);
    if(!room || room.host!==socket.id) return;
if(room.players.size<1) return cb?.({error:"Нужен хотя бы 1 игрок"});
    room.round=1; room.phase="play"; room.judge=null; room.prompt=black[Math.floor(Math.random()*black.length)];
    emit(room); cb?.({ok:true});
  });
  socket.on("playCards", ({code,cards}, cb) => {
    const room=rooms.get(code), p=room?.players.get(socket.id);
    if(!room||!p||room.phase!=="play") return;
    if(!Array.isArray(cards)||cards.length<1||cards.length>2||new Set(cards).size!==cards.length) return;
    if(cards.some(c=>!p.hand.includes(c))) return cb?.({error:"Некорректные карты"});
    p.hand=p.hand.filter(c=>!cards.includes(c));
    room.submissions.push({id:socket.id,text:cards.join(" + "),cards});

if(room.submissions.length===room.players.size) {
  if(room.players.size===1) {
    room.winner=socket.id;
    p.score += [5,10,15].includes(room.round)?2:1;
    room.phase="result";
for(const player of room.players.values()) {
  refill(room,player);
  io.to(player.id).emit("hand",player.hand);
}  } else {
    room.phase="vote";
  }
}

emit(room); cb?.({ok:true});
  });
  socket.on("vote", ({code,target}, cb) => {
    const room=rooms.get(code);
    if(!room||room.phase!=="vote"||target===socket.id||!room.submissions.some(s=>s.id===target)||room.votes[socket.id]) return;
    room.votes[socket.id]=target;
    if(Object.keys(room.votes).length===room.players.size) {
      const counts={}; Object.values(room.votes).forEach(id=>counts[id]=(counts[id]||0)+1);
      const max=Math.max(...Object.values(counts));
      const winners=Object.keys(counts).filter(id=>counts[id]===max);
      room.winner=winners[Math.floor(Math.random()*winners.length)];
      const winner=room.players.get(room.winner);
      if(winner) winner.score += [5,10,15].includes(room.round)?2:1;
      room.phase="result";
for(const p of room.players.values()) {
  refill(room,p);
  io.to(p.id).emit("hand",p.hand);
}    }
    emit(room); cb?.({ok:true});
  });
  socket.on("nextRound", ({code}, cb) => {
    const room=rooms.get(code); if(!room||room.host!==socket.id||room.phase!=="result") return;
    if(room.round>=15) { room.phase="finished"; emit(room); return; }
    room.round++; room.phase="play"; room.submissions=[]; room.votes={}; room.winner=null;
    room.prompt=black[Math.floor(Math.random()*black.length)];
    emit(room); cb?.({ok:true});
  });
  socket.on("replaceHand", ({code}, cb) => {
    const room=rooms.get(code), p=room?.players.get(socket.id);
    if(!room||!p||p.usedReplace||room.phase!=="play") return;
    room.deck.push(...p.hand); p.hand=[];
    for(let i=0;i<7;i++) p.hand.push(room.deck.pop());
    p.usedReplace=true; cb?.({ok:true,hand:p.hand});
  });
  socket.on("disconnect", () => {
    for(const room of rooms.values()) {
      const p=room.players.get(socket.id);
      if(p){p.connected=false; emit(room);}
    }
  });
});
const port=process.env.PORT||3000;
server.listen(port,()=>console.log(`Zlobnaya Koloda on ${port}`));
