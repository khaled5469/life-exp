// Synthetic data only. No real person, credentials or financial accounts.
function createDemoSave(today="2027-01-01"){
 const day=offset=>{const d=new Date(today+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10)};
 const item=(id,name,type,amount,date,repeat="once")=>({id,name,type,amount,date,repeat,endDate:""});
 const space=(accounts)=>({accounts,transactions:[],budgets:[],debts:[],categories:{income:[],expense:[]}});
 const personal=space([{id:"demo-bank",name:"Demo Bank",type:"Bank",opening:2200},{id:"demo-cash",name:"Demo Cash",type:"Cash",opening:55},{id:"demo-wallet",name:"Demo Wallet",type:"E-wallet",opening:120},{id:"demo-savings",name:"Demo Savings",type:"Savings",opening:400}]);
 const business=space([{id:"demo-biz-bank",name:"Demo Business",type:"Bank",opening:1000}]);
 const tx=(s,type,amount,title,date,account,category,note="")=>s.transactions.push({id:"sample-tx-"+(s===personal?"p":"b")+"-"+s.transactions.length,type,amount,title,date,account,category,recurring:false,note});
 for(let i=-59;i<=0;i++){
  if(i%29===0)tx(personal,"income",2800,"Sample salary",day(i),"Demo Bank","Salary");
  if(i%28===-1)tx(personal,"expense",850,"Sample rent",day(i),"Demo Bank","Housing");
  if(i%5===0)tx(personal,"expense",35+Math.abs(i)%30,"Sample groceries",day(i),"Demo Bank","Food & dining");
  if(i%3===0)tx(personal,"expense",10+Math.abs(i)%17,"Sample meal",day(i),"Demo Wallet","Food & dining");
  if(i%7===0)tx(personal,"expense",45,"Sample fuel",day(i),"Demo Bank","Transport");
  if(i%10===0)tx(business,"income",360+Math.abs(i)*10,"Sample invoice",day(i),"Demo Business","Business income");
  if(i%8===0)tx(business,"expense",130,"Sample supplies",day(i),"Demo Business","Business costs");
 }
 personal.transactions.push({id:"demo-transfer",type:"transfer",amount:300,title:"Sample savings transfer",date:day(-2),account:"Demo Bank",toAccount:"Demo Savings",category:null,recurring:false,note:"Fictional demo, no money moved"});
 personal.budgets=[{id:"demo-budget-1",amount:500,category:"Food & dining"},{id:"demo-budget-2",amount:300,category:"Transport"}];
 personal.debts=[{id:"sample-loan",type:"instalment",name:"Demo installment",lender:"Sample lender",original:3000,outstanding:2200,minimumPayment:180,missedPayments:1,lateCharges:10,dueDate:day(5),note:"Synthetic only"},{id:"sample-phone",type:"postpaid",name:"Sample phone bill",lender:"Demo Telco",billPastDue:40,billCurrentDue:95,billUnbilled:35,billPlan:65,billDigital:30,lateCharges:0,dueDate:day(4),note:"Synthetic only"}];
 personal.planner={startDate:today,days:30,opening:700,includeDebt:true,items:[item("demo-pay","Sample payday","income",2800,day(6),"monthly"),item("demo-rent","Sample rent","expense",850,day(8),"monthly"),item("demo-groceries","Sample groceries","expense",120,day(1),"weekly")]};
 business.planner={startDate:today,days:30,opening:1000,includeDebt:true,items:[item("demo-invoice","Sample invoice","income",800,day(10)),item("demo-supply","Sample materials","expense",400,day(4))]};
 const health={target:1900,entries:[],plans:[],workouts:[],water:[],waterTarget:1600,weights:[]};
 for(let i=-34;i<=0;i++){
  const date=day(i),foods=[["Breakfast","Sample eggs and toast",300+Math.abs(i)%100],["Lunch","Sample rice and chicken",550+Math.abs(i)%120],["Dinner","Sample noodles and vegetables",550+Math.abs(i)%90]];
  for(let j=0;j<foods.length;j++){const [meal,food,kcal]=foods[j],id="demo-food-"+(34+i)+"-"+j;if(i<0||j<2){health.entries.push({id,date,meal,food,kcal})}if(i>=-7)health.plans.push({id:"demo-plan-"+(34+i)+"-"+j,date,meal,food,kcal,loggedEntryId:(i<0||j<2)?id:null})}
  if(i%2===0)health.workouts.push({id:"demo-workout-"+(34+i),date,title:"Sample walking session",category:"Cardio",difficulty:"Any level",equipment:"None",minutes:30,done:true,notes:"Synthetic demo, not a recommendation",burnedKcal:100+Math.abs(i)%80,source:"aolon",distanceKm:2.1,steps:2400,exercises:[{id:"sample-walk-"+(34+i),name:"Walking",libraryId:"walk",sets:null,reps:null,minutes:30}]});
  for(let j=0;j<(i===0?2:3);j++)health.water.push({id:"demo-water-"+(34+i)+"-"+j,date,ml:500});
  if(i%3===0)health.weights.push({id:"demo-weight-"+(34+i),date,kg:Math.round((80+Math.abs(i)*.025)*10)/10});
 }
 health.workouts.push({id:"demo-future-workout",date:today,title:"Sample strength session",category:"Strength",difficulty:"Beginner",equipment:"Bodyweight",minutes:20,done:false,notes:"Demo only",burnedKcal:null,source:"manual",distanceKm:null,steps:null,exercises:[{id:"sample-squat",name:"Bodyweight squat",libraryId:"squat",sets:2,reps:8,minutes:null},{id:"sample-wall-push-up",name:"Wall push-up",libraryId:"wall-push-up",sets:2,reps:6,minutes:null}]});
 const tasks=[{id:"demo-task-1",title:"Sample: review spending",priority:"High",area:"Finance",date:day(-1),notes:"Fictional",completedAt:null},{id:"demo-task-2",title:"Sample: plan lunch",priority:"Normal",area:"Health",date:today,notes:"",completedAt:null},{id:"demo-task-3",title:"Sample: prepare project notes",priority:"Normal",area:"Work",date:day(3),notes:"",completedAt:null},{id:"demo-task-4",title:"Sample: tidy workspace",priority:"Low",area:"Personal",date:today,notes:"",completedAt:today}];
 const calendar=[{id:"demo-event-1",title:"Sample appointment",date:day(2),time:"10:00",notes:"Fictional demo event"}];
 return {format:"life-exp-save",version:1,exportedAt:today+"T12:00:00.000Z",data:{profile:{name:"LIFE EXP Demo",headline:"Fictional sample data only",location:"Demo profile",dateOfBirth:"1998-01-01",height:"175",weight:"80",gender:"male"},cards:[],profileCards:[],financeCards:[],finances:{personal,business},calendar,health,tasks,theme:"dark",cashFlowMode:"big"},media:{avatar:null,cover:null}};
}
module.exports={createDemoSave};
if(require.main===module)process.stdout.write(JSON.stringify(createDemoSave(process.argv[2]),null,2));
