import 'dotenv/config';
import express from 'express';
import session from 'express-session';
import SQLiteStoreFactory from 'connect-sqlite3';
import Database from 'better-sqlite3';
import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { google } from 'googleapis';
import helmet from 'helmet';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname=path.dirname(fileURLToPath(import.meta.url));
const app=express();
const db=new Database(path.join(__dirname,'golis.sqlite'));
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,price REAL NOT NULL,category TEXT NOT NULL,emoji TEXT DEFAULT '🛍️',active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT,customer_name TEXT NOT NULL,phone TEXT NOT NULL,address TEXT NOT NULL,payment TEXT NOT NULL,items_json TEXT NOT NULL,total REAL NOT NULL,status TEXT DEFAULT 'Cusub',created_at TEXT DEFAULT CURRENT_TIMESTAMP);
`);
const count=db.prepare('SELECT COUNT(*) n FROM products').get().n;
if(!count){
 const seed=[
 ['Bariis',12,'Raashin','🍚'],['Sonkor',8,'Raashin','🧂'],
 ['Moos',2,'Khudaar & Miro','🍌'],['Tufaax',3,'Khudaar & Miro','🍎'],
 ['Caano',2,'Caano & Cabitaan','🥛'],['Biyo',1,'Caano & Cabitaan','💧'],
 ['Kalluun',7,'Hilib & Kalluun','🐟'],['Saabuun',2,'Nadiifin & Guri','🧼'],
 ['Buskud',1.5,'Buskud & Macmacaan','🍪']
 ];
 const insert=db.prepare('INSERT INTO products(name,price,category,emoji) VALUES(?,?,?,?)');
 const tx=db.transaction(rows=>rows.forEach(r=>insert.run(...r)));tx(seed);
}
const SQLiteStore=session.SQLiteStore || SQLiteStoreFactory(session);
app.use(helmet({contentSecurityPolicy:false}));
app.use(express.json({limit:'100kb'}));
app.use(session({
 store:new SQLiteStore({db:'sessions.sqlite',dir:__dirname}),
 secret:process.env.SESSION_SECRET||'development-secret-change-this',
 resave:false,saveUninitialized:false,
 cookie:{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:8*60*60*1000}
}));
app.use(passport.initialize());app.use(passport.session());
passport.serializeUser((u,done)=>done(null,u));
passport.deserializeUser((u,done)=>done(null,u));
let gmailRefreshToken=null;
const configured=!!(process.env.GOOGLE_CLIENT_ID&&process.env.GOOGLE_CLIENT_SECRET&&process.env.GOOGLE_CALLBACK_URL);
if(configured){
 passport.use(new GoogleStrategy({
  clientID:process.env.GOOGLE_CLIENT_ID,clientSecret:process.env.GOOGLE_CLIENT_SECRET,
  callbackURL:process.env.GOOGLE_CALLBACK_URL,
  scope:['profile','email','https://www.googleapis.com/auth/gmail.send'],
  accessType:'offline',prompt:'consent'
 },(accessToken,refreshToken,profile,done)=>{
  const email=(profile.emails?.[0]?.value||'').toLowerCase();
  if(email!==(process.env.ADMIN_EMAIL||'').toLowerCase())return done(null,false);
  if(refreshToken)gmailRefreshToken=refreshToken;
  done(null,{id:profile.id,email,name:profile.displayName});
 }));
}
const admin=(req,res,next)=>req.isAuthenticated?.()?next():res.status(401).json({error:'Fadlan marka hore Google Admin ku gal.'});
const clean=s=>String(s??'').trim();
async function sendEmail(order){
 if(!gmailRefreshToken)throw new Error('Admin-ku weli Gmail OAuth ma oggolaan.');
 const auth=new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID,process.env.GOOGLE_CLIENT_SECRET,process.env.GOOGLE_CALLBACK_URL);
 auth.setCredentials({refresh_token:gmailRefreshToken});
 const gmail=google.gmail({version:'v1',auth});
 const lines=[
  `Dalab cusub #${order.id}`,`Magac: ${order.customer_name}`,`Telefoon: ${order.phone}`,
  `Cinwaan: ${order.address}`,`Habka lacagta: ${order.payment}`,
  `Alaab: ${order.items.map(x=>`${x.name} x${x.quantity}`).join(', ')}`,`Wadarta: $${order.total.toFixed(2)}`
 ];
 const raw=Buffer.from(`To: ${process.env.NOTIFICATION_EMAIL}\r\nSubject: Golis Store - Dalab cusub #${order.id}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${lines.join('\n')}`).toString('base64url');
 await gmail.users.messages.send({userId:'me',requestBody:{raw}});
}
app.get('/auth/google',(req,res,next)=>{
 if(!configured)return res.status(503).send('Google OAuth wali lama dejin. Buuxi environment variables-ka.');
 passport.authenticate('google',{scope:['profile','email','https://www.googleapis.com/auth/gmail.send'],accessType:'offline',prompt:'consent'})(req,res,next);
});
app.get('/auth/google/callback',(req,res,next)=>passport.authenticate('google',{failureRedirect:'/?login=failed'})(req,res,()=>res.redirect('/?login=success')));
app.post('/auth/logout',(req,res)=>req.logout(()=>req.session.destroy(()=>res.json({ok:true}))));
app.get('/api/session',(req,res)=>res.json({authenticated:!!req.user,user:req.user?{email:req.user.email,name:req.user.name}:null}));
app.get('/api/products',(req,res)=>res.json(db.prepare('SELECT id,name,price,category,emoji FROM products WHERE active=1 ORDER BY id').all()));
app.post('/api/orders',async(req,res)=>{
 try{
  const {name,phone,address,payment,items}=req.body||{};
  if(!clean(name)||!clean(phone)||!clean(address)||!Array.isArray(items)||!items.length)return res.status(400).json({error:'Buuxi magaca, telefoonka, cinwaanka iyo cart-ka.'});
  const ids=[...new Set(items.map(x=>Number(x.id)))];
  if(ids.some(x=>!Number.isInteger(x)||x<1))return res.status(400).json({error:'Alaab khaldan.'});
  const ps=ids.map(()=>'?').join(',');
  const products=db.prepare(`SELECT id,name,price FROM products WHERE active=1 AND id IN (${ps})`).all(...ids);
  const map=new Map(products.map(p=>[p.id,p]));let total=0;const normalized=[];
  for(const item of items){const p=map.get(Number(item.id)),q=Number(item.quantity);if(!p||!Number.isInteger(q)||q<1||q>99)return res.status(400).json({error:'Tirada alaabta ma saxna.'});total+=p.price*q;normalized.push({id:p.id,name:p.name,price:p.price,quantity:q});}
  const result=db.prepare('INSERT INTO orders(customer_name,phone,address,payment,items_json,total) VALUES(?,?,?,?,?,?)').run(clean(name),clean(phone),clean(address),clean(payment||'Cash on Delivery'),JSON.stringify(normalized),total);
  const order={id:Number(result.lastInsertRowid),customer_name:clean(name),phone:clean(phone),address:clean(address),payment:clean(payment),items:normalized,total};
  let emailSent=false;try{await sendEmail(order);emailSent=true;}catch(e){console.error('Gmail notification pending:',e.message);}
  res.status(201).json({ok:true,orderId:order.id,emailSent});
 }catch(e){console.error(e);res.status(500).json({error:'Dalabka lama kaydin.'});}
});
app.get('/api/admin/orders',admin,(req,res)=>{
 res.json(db.prepare('SELECT * FROM orders ORDER BY id DESC').all().map(o=>({...o,items:JSON.parse(o.items_json)})));
});
app.patch('/api/admin/orders/:id',admin,(req,res)=>{
 const allowed=['Cusub','La diyaarinayo','La geeyay','La joojiyay'];
 if(!allowed.includes(req.body.status))return res.status(400).json({error:'Status khaldan.'});
 const r=db.prepare('UPDATE orders SET status=? WHERE id=?').run(req.body.status,Number(req.params.id));res.json({ok:r.changes>0});
});
app.post('/api/admin/products',admin,(req,res)=>{
 const {name,price,category,emoji='🛍️'}=req.body||{};
 if(!clean(name)||!Number.isFinite(Number(price))||Number(price)<0||!clean(category))return res.status(400).json({error:'Xogta alaabta sax ma aha.'});
 const r=db.prepare('INSERT INTO products(name,price,category,emoji) VALUES(?,?,?,?)').run(clean(name),Number(price),clean(category),clean(emoji));res.status(201).json({id:Number(r.lastInsertRowid)});
});
app.put('/api/admin/products/:id',admin,(req,res)=>{
 const {name,price,category,emoji='🛍️'}=req.body||{};
 if(!clean(name)||!Number.isFinite(Number(price))||Number(price)<0||!clean(category))return res.status(400).json({error:'Xogta alaabta sax ma aha.'});
 db.prepare('UPDATE products SET name=?,price=?,category=?,emoji=? WHERE id=?').run(clean(name),Number(price),clean(category),clean(emoji),Number(req.params.id));res.json({ok:true});
});
app.delete('/api/admin/products/:id',admin,(req,res)=>{db.prepare('UPDATE products SET active=0 WHERE id=?').run(Number(req.params.id));res.json({ok:true});});
app.use(express.static(path.join(__dirname,'public')));
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
const port=Number(process.env.PORT||3000);app.listen(port,'0.0.0.0',()=>console.log(`Golis Store listening on ${port}`));
