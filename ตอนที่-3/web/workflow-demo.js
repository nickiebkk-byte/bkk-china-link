const demoCompanies=[
 {id:'demo-a',name:'ALPHA DEMO · HOME'},
 {id:'demo-b',name:'BETA DEMO · KITCHEN'},
 {id:'demo-c',name:'CHARLIE DEMO · LIFESTYLE'}
];
function buildWorkDemo(kind,buyer,now=Date.now()){
 const daysAgo=n=>now-n*86400000;
 const due=n=>bangkokDate(now+n*86400000);
 const quote=(cny,qty,moq,lead=15)=>({cny,qty,moq,lead});
 const history=(action,days,note='',q=null)=>({action,at:daysAgo(days),note,...(q?{quote:q}:{})});
 const row=(id,company,status,details,events,options={})=>({
  id:'demo-'+id,kind,company_id:company,company:demoCompanies.find(c=>c.id===company)?.name,
  source_id:options.source?'demo-'+options.source:null,status,details,history:events,
  created:events[0].at,touched:events.at(-1).at,buyer_sent:options.buyerDays==null?null:daysAgo(options.buyerDays),
  due:options.dueDays==null?null:due(options.dueDays)
 });
 const box={name:'กล่องพับ 28 ลิตร',model:'DEMO BOX-28'};
 const spoon={name:'ช้อนตวงดิจิทัล',model:'DEMO MS-11'};
 const cup={name:'แก้วกวนอัตโนมัติ',model:'DEMO MIX-01'};
 const kettle={name:'กาต้มน้ำ 1.2 ลิตร',model:'DEMO KT-12'};
 const q1=quote(19.8,500,300),q2=quote(18.9,500,500),q3=quote(21.5,300,300),q4=quote(14.2,600,300);
 const groups={
  field:[
   row('field-source',null,'captured',{...box,shop:'DEMO Market Hall',booth:'DEMO A-018',note:'เก็บข้อมูลหน้าบูธเพื่อเทียบราคา 3 บริษัท'},[history('capture',8)]),
   row('field-a','demo-a','vendor',{...box,qty:500,quote:q1},[history('assign',7),history('quote',5,'ราคาเสนอรอบแรก',q1),history('revise',3,'ขอราคาที่ ¥19 หรือต่ำกว่าสำหรับ 500 ชิ้น')],{source:'field-source',buyerDays:7,dueDays:-1}),
   row('field-b','demo-b','buyer',{...box,qty:500,quote:q2},[history('assign',7),history('quote',2,'ราคาเมื่อสั่ง 500 ชิ้น',q2)],{source:'field-source',buyerDays:7,dueDays:2}),
   row('field-c','demo-c','approved',{...box,qty:300,quote:q3},[history('assign',7),history('quote',5,'เปิดล็อตทดลอง 300 ชิ้น',q3),history('approve',3,'อนุมัติล็อตทดลอง')],{source:'field-source',buyerDays:7,dueDays:0}),
   row('field-local','demo-a','captured',{...spoon,booth:'DEMO B-041',note:'จดสเปกเบื้องต้น รอ Buyer มอบหมาย'},[history('capture',1)])
  ],
  offer:[
   row('offer-new','demo-a','buyer',{...cup,...q4,note:'มีให้เลือกสองสี'},[history('quote',1,'เสนอล็อตทดลอง',q4)]),
   row('offer-revise','demo-b','vendor',{...spoon,...quote(11,600,300)},[history('quote',6,'เสนอราคาครั้งแรก',quote(11,600,300)),history('revise',2,'ขอยืนยันจำนวนต่อลังและราคาที่ 1,000 ชิ้น')],{buyerDays:2,dueDays:1}),
   row('offer-done','demo-c','approved',{...kettle,...quote(28,300,200)},[history('quote',5,'ราคาสำหรับล็อตทดลอง',quote(28,300,200)),history('approve',2,'อนุมัติข้อเสนอ')],{buyerDays:2}),
   row('offer-reject','demo-a','rejected',{name:'เครื่องซีลสุญญากาศ',model:'DEMO VS-30',...quote(33,400,400)},[history('quote',8,'เสนอราคา',quote(33,400,400)),history('reject',4,'ต้นทุนสูงกว่ากรอบ')],{buyerDays:4})
  ],
  request:[
   row('request-find','demo-a','vendor',{...kettle,cny:25,qty:500,trial:100,note:'ความจุ 1.2 ลิตร',flexible:'ยืดหยุ่นเรื่องสี'},[history('send',5),history('accept',4)],{buyerDays:5,dueDays:-1}),
   row('request-quote','demo-b','buyer',{...box,cny:20,qty:500,trial:150,note:'หน้าเปิด วางซ้อนได้',quote:q1},[history('send',5),history('quote',1,'มีรุ่นตรงสเปก',q1)],{buyerDays:5,dueDays:2}),
   row('request-question','demo-c','buyer',{...cup,cny:13,qty:800,trial:200,note:'ต้องการฝาปิด'},[history('send',4),history('question',1,'รับฝาแบบใสได้หรือไม่')],{buyerDays:4,dueDays:1}),
   row('request-cancel','demo-a','cancelled',{...spoon,cny:9,qty:600,trial:150},[history('send',9),history('unavailable',7,'หาไม่ได้ในราคาที่ขอ'),history('cancel',6,'ปิดโจทย์นี้')],{buyerDays:9,dueDays:-4})
  ]
 };
 const sequences=new Map();
 const examples=Object.values(groups).flat().sort((a,b)=>a.created-b.created||a.id.localeCompare(b.id));
 for(const item of examples){
  const prefix=item.company?.slice(0,3)??'HOM';
  const month=bangkokDate(item.created).slice(0,7).replace('-','');
  const stem=prefix+'-'+month, next=(sequences.get(stem)??0)+1;
  sequences.set(stem,next);
  item.reference_number=stem+'-'+String(next).padStart(3,'0');
 }
 const items=groups[kind];
 return {items:buyer?items:items.filter(item=>item.company_id==='demo-a'),companies:buyer?demoCompanies:[]};
}
