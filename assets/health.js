/* HEALTH DIARY */
const HEALTH_DIARY_KEY="life_exp_health_diary_v1";
let healthDiaryDay=lifeDateToday(),healthDayClock=healthDiaryDay,healthFollowToday=true;
let healthRenderedDay="",healthRenderedToday="",healthRenderedPastView=null;
// Selecting today follows the device's local calendar. An explicitly
// selected historical or future day stays pinned even after it becomes today.
function healthSetDiaryDay(value){
 if(!lifeValidDate(value))return false;
 healthDiaryDay=value;healthFollowToday=value===lifeDateToday();return true;
}
function healthUpdateCalendarClock(today=lifeDateToday()){
 if(!lifeValidDate(today)||today===healthDayClock)return false;
 if(healthFollowToday){
  if(healthDiaryDay===healthDayClock)healthDiaryDay=today;
  else if(healthDiaryDay!==today)healthFollowToday=false;
 }
 healthDayClock=today;return true;
}
function lifeCanRefreshLocalCalendar(){
 return storageGet(KEY_LOGIN)==="true"&&!document.hidden&&!(typeof lifeSaveBusy!=="undefined"&&lifeSaveBusy)
  &&!document.getElementById("lifeDialogOverlay")&&!document.getElementById("cfModal");
}
function healthRefreshSelectedView(){
 if(!lifeCanRefreshLocalCalendar())return false;
 const changed=healthUpdateCalendarClock();
 if(changed||healthRenderedDay!==healthDiaryDay||healthRenderedToday!==lifeDateToday()||(typeof watchViewNeedsRefresh==="function"&&watchViewNeedsRefresh("healthScreen"))||(healthRenderedPastView&&typeof watchPastViewChanged==="function"&&watchPastViewChanged(healthRenderedPastView,watchPastDisplay()))){
  renderHealthDiary();return true;
 }
 return false;
}
let healthEditingId=null,healthMealRevision=null,healthPlanSourceRevision=null;
function lifeValidDate(value){
 return typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value+"T12:00:00Z"))&&new Date(value+"T12:00:00Z").toISOString().slice(0,10)===value;
}
/* LOCAL FOOD LIBRARY: user-defined calories per unit and immutable portions. */
function healthFoodDecimal(input,places,max){
 if(!["number","string"].includes(typeof input))return null;
 const raw=String(input).trim();
 if(raw.length>20||!new RegExp("^(?:[0-9]+(?:\\.[0-9]{1,"+places+"})?|\\.[0-9]{1,"+places+"})$").test(raw))return null;
 const [whole,fraction=""]=raw.split("."),scaled=BigInt(whole||"0")*10n**BigInt(places)+BigInt(fraction.padEnd(places,"0")||"0");
 if(scaled>BigInt(max)*10n**BigInt(places))return null;
 return Number(scaled);
}
function healthFoodValid(e){
 return !!e&&typeof e==="object"&&!Array.isArray(e)&&Object.keys(e).length===4&&typeof e.id==="string"&&/^food-[a-zA-Z0-9_-]{1,90}$/.test(e.id)&&typeof e.name==="string"&&e.name.trim()===e.name&&e.name.length>0&&e.name.length<=120&&typeof e.unit==="string"&&e.unit.trim()===e.unit&&e.unit.length>0&&e.unit.length<=30&&typeof e.perUnitKcal==="number"&&healthFoodDecimal(e.perUnitKcal,2,100000)!==null;
}
function healthFoodListValid(items){
 return Array.isArray(items)&&items.length<=500&&items.every(healthFoodValid)&&new Set(items.map(e=>e.id)).size===items.length;
}
function healthFoodCalories(perUnit,quantity){
 const a=healthFoodDecimal(perUnit,2,100000),b=healthFoodDecimal(quantity,3,1000);
 if(a===null||b===null||b<=0)return null;
 const total=(BigInt(a)*BigInt(b)+50000n)/100000n;
 return total<=100000n?Number(total):null;
}
function healthFoodPortionValid(p){
 return !!p&&typeof p==="object"&&!Array.isArray(p)&&Object.keys(p).length===5&&healthFoodValid({id:p.foodId,name:p.name,unit:p.unit,perUnitKcal:p.perUnitKcal})&&typeof p.quantity==="number"&&healthFoodCalories(p.perUnitKcal,p.quantity)!==null;
}
function healthFoodPortionMatches(record){
 return (record.foodPortion===undefined||healthFoodPortionValid(record.foodPortion)&&record.food===record.foodPortion.name&&record.kcal===healthFoodCalories(record.foodPortion.perUnitKcal,record.foodPortion.quantity))&&healthDrinkDetailsMatch(record);
}
function healthFoodPortionLabel(p){return healthFoodPortionValid(p)?p.quantity+" × "+p.unit+" · "+p.perUnitKcal+" kcal per "+p.unit:""}
/* Built-in restaurant estimates. Kept separate from personal foods so updates
 * cannot replace user definitions or recalculate historical meal snapshots.
 * See docs/restaurant-food-presets.md for portion assumptions and references. */
// User-supplied Malaysian menu, names only; no menu artwork or prices. Values are
// comparable-portion/component estimates, not published nutrition of the venue.
const HEALTH_MENU_ROWS=Object.freeze([
 ["fried-rice","menu-nasi-goreng-biasa","Nasi goreng biasa","plate",640,"Approx. 637 kcal base (330 g generic fried rice). Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-telur-mata","Nasi goreng telur mata","plate",740,"Approx. 637 kcal base (330 g generic fried rice) + 100 kcal for one fried egg. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-thai","Nasi goreng thai","plate",680,"Approx. 637 kcal base (330 g generic fried rice) + 40 kcal for seasoning/oil. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-kampung-ayam","Nasi goreng kampung ayam","plate",790,"Approx. 637 kcal base (330 g generic fried rice) + 150 kcal for anchovy seasoning and chicken. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-kg-pattaya","Nasi goreng kg. pattaya","plate",780,"Approx. 637 kcal base (330 g generic fried rice) + 140 kcal for kampung seasoning and omelette. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-kg-campur","Nasi goreng kg. campur","plate",850,"Approx. 637 kcal base (330 g generic fried rice) + 210 kcal for seasoning and mixed protein. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-kg-seafood","Nasi goreng kg. seafood","plate",780,"Approx. 637 kcal base (330 g generic fried rice) + 140 kcal for seasoning and seafood. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-kg-sotong","Nasi goreng kg. sotong","plate",780,"Approx. 637 kcal base (330 g generic fried rice) + 140 kcal for seasoning and squid. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-kg-udang","Nasi goreng kg. udang","plate",770,"Approx. 637 kcal base (330 g generic fried rice) + 130 kcal for seasoning and prawns. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-kg-daging","Nasi goreng kg. daging","plate",830,"Approx. 637 kcal base (330 g generic fried rice) + 190 kcal for seasoning and beef. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-ayam","Nasi goreng ayam","plate",760,"Approx. 637 kcal base (330 g generic fried rice) + 120 kcal for chicken. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-ayam-merah","Nasi goreng ayam merah","plate",810,"Approx. 637 kcal base (330 g generic fried rice) + 170 kcal for chicken and sauce. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-ayam-kunyit","Nasi goreng ayam kunyit","plate",800,"Approx. 637 kcal base (330 g generic fried rice) + 160 kcal for turmeric-fried chicken. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-daging","Nasi goreng daging","plate",790,"Approx. 637 kcal base (330 g generic fried rice) + 150 kcal for beef. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-daging-merah","Nasi goreng daging merah","plate",840,"Approx. 637 kcal base (330 g generic fried rice) + 200 kcal for beef and sauce. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-daging-kunyit","Nasi goreng daging kunyit","plate",830,"Approx. 637 kcal base (330 g generic fried rice) + 190 kcal for turmeric-fried beef. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-udang","Nasi goreng udang","plate",730,"Approx. 637 kcal base (330 g generic fried rice) + 90 kcal for prawns. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-sotong","Nasi goreng sotong","plate",740,"Approx. 637 kcal base (330 g generic fried rice) + 100 kcal for squid. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-pattaya","Nasi goreng pattaya","plate",740,"Approx. 637 kcal base (330 g generic fried rice) + 100 kcal for omelette. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-pattaya-ayam","Nasi goreng pattaya ayam","plate",860,"Approx. 637 kcal base (330 g generic fried rice) + 220 kcal for omelette and chicken. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-pattaya-daging","Nasi goreng pattaya daging","plate",890,"Approx. 637 kcal base (330 g generic fried rice) + 250 kcal for omelette and beef. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-cili-padi","Nasi goreng cili padi","plate",660,"Approx. 637 kcal base (330 g generic fried rice) + 20 kcal for chilli/oil. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-belacan","Nasi goreng belacan","plate",680,"Approx. 637 kcal base (330 g generic fried rice) + 40 kcal for shrimp paste and oil. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-u-s-a-special","Nasi goreng u.s.a special","plate",920,"Approx. 637 kcal base (330 g generic fried rice) + 280 kcal for meat sauce and egg; exact filling unknown. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-u-s-a-ayam","Nasi goreng u.s.a ayam","plate",860,"Approx. 637 kcal base (330 g generic fried rice) + 220 kcal for chicken and egg. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-u-s-a-daging","Nasi goreng u.s.a daging","plate",890,"Approx. 637 kcal base (330 g generic fried rice) + 250 kcal for beef and egg. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-u-s-a-seafood","Nasi goreng u.s.a seafood","plate",830,"Approx. 637 kcal base (330 g generic fried rice) + 190 kcal for seafood and egg. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-u-s-a-campur","Nasi goreng u.s.a campur","plate",920,"Approx. 637 kcal base (330 g generic fried rice) + 280 kcal for mixed protein and egg. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-cendawan","Nasi goreng cendawan","plate",680,"Approx. 637 kcal base (330 g generic fried rice) + 40 kcal for mushrooms and oil. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-ikan-masin","Nasi goreng ikan masin","plate",700,"Approx. 637 kcal base (330 g generic fried rice) + 60 kcal for salted fish. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-hailam","Nasi goreng hailam","plate",710,"Approx. 637 kcal base (330 g generic fried rice) + 70 kcal for gravy. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-paprik-ayam","Nasi goreng paprik ayam","plate",790,"Approx. 637 kcal base (330 g generic fried rice) + 150 kcal for chicken and vegetable sauce. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-paprik-daging","Nasi goreng paprik daging","plate",820,"Approx. 637 kcal base (330 g generic fried rice) + 180 kcal for beef and vegetable sauce. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-paprik-seafood","Nasi goreng paprik seafood","plate",780,"Approx. 637 kcal base (330 g generic fried rice) + 140 kcal for seafood and vegetable sauce. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-paprik-campur","Nasi goreng paprik campur","plate",840,"Approx. 637 kcal base (330 g generic fried rice) + 200 kcal for mixed protein and vegetable sauce. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-ladna","Nasi goreng ladna","plate",720,"Approx. 637 kcal base (330 g generic fried rice) + 80 kcal for gravy. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-kerabu","Nasi goreng kerabu","plate",690,"Approx. 637 kcal base (330 g generic fried rice) + 50 kcal for herbs/seasoning. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-cina","Nasi goreng cina","plate",640,"Approx. 637 kcal base (330 g generic fried rice). Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-tomyam","Nasi goreng tomyam","plate",690,"Approx. 637 kcal base (330 g generic fried rice) + 50 kcal for tomyam seasoning. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-ikan-bilis","Nasi goreng ikan bilis","plate",700,"Approx. 637 kcal base (330 g generic fried rice) + 60 kcal for anchovies. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-kambing","Nasi goreng kambing","plate",820,"Approx. 637 kcal base (330 g generic fried rice) + 180 kcal for mutton. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-kerang","Nasi goreng kerang","plate",740,"Approx. 637 kcal base (330 g generic fried rice) + 100 kcal for cockles. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-kicap","Nasi goreng kicap","plate",670,"Approx. 637 kcal base (330 g generic fried rice) + 30 kcal for soy sauce. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-nenas","Nasi goreng nenas","plate",690,"Approx. 637 kcal base (330 g generic fried rice) + 50 kcal for pineapple and seasoning. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-volcano","Nasi goreng volcano","plate",770,"Approx. 637 kcal base (330 g generic fried rice) + 130 kcal for extra sauce/toppings; exact recipe unknown. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-ayam-special","Nasi goreng ayam special","plate",810,"Approx. 637 kcal base (330 g generic fried rice) + 170 kcal for chicken and extra sauce; exact recipe unknown. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-mamak","Nasi goreng mamak","plate",640,"Approx. 637 kcal base (330 g generic fried rice). Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-tandoori","Nasi goreng tandoori","plate",790,"Approx. 637 kcal base (330 g generic fried rice) + 150 kcal for tandoori chicken. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-basah","Nasi goreng basah","plate",700,"Approx. 637 kcal base (330 g generic fried rice) + 60 kcal for wet gravy. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-tomyam-ayam","Nasi goreng tomyam ayam","plate",810,"Approx. 637 kcal base (330 g generic fried rice) + 170 kcal for chicken and tomyam seasoning. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-ayam-sambal","Nasi goreng ayam sambal","plate",800,"Approx. 637 kcal base (330 g generic fried rice) + 160 kcal for chicken and sambal. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-daging-sambal","Nasi goreng daging sambal","plate",830,"Approx. 637 kcal base (330 g generic fried rice) + 190 kcal for beef and sambal. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-tomyam-seafood","Nasi goreng tomyam seafood","plate",780,"Approx. 637 kcal base (330 g generic fried rice) + 140 kcal for seafood and tomyam seasoning. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-tomyam-daging","Nasi goreng tomyam daging","plate",840,"Approx. 637 kcal base (330 g generic fried rice) + 200 kcal for beef and tomyam seasoning. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-ayam-blackpepper","Nasi goreng ayam blackpepper","plate",800,"Approx. 637 kcal base (330 g generic fried rice) + 160 kcal for chicken and pepper sauce. Recipe and plate size vary."],
 ["fried-rice","menu-nasi-goreng-daging-blackpepper","Nasi goreng daging blackpepper","plate",830,"Approx. 637 kcal base (330 g generic fried rice) + 190 kcal for beef and pepper sauce. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-biasa","Maggi goreng biasa","plate",450,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg). Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-double","Maggi goreng double","plate",800,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 345 kcal for second instant-noodle packet. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-telur-mata","Maggi goreng telur mata","plate",550,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 100 kcal for fried egg. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-ayam","Maggi goreng ayam","plate",570,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 120 kcal for chicken. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-kampung","Maggi goreng kampung","plate",490,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 40 kcal for anchovy seasoning/oil. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-double-ayam","Maggi goreng double ayam","plate",920,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 465 kcal for second packet and chicken. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-daging","Maggi goreng daging","plate",600,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 150 kcal for beef. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-double-daging","Maggi goreng double daging","plate",940,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 495 kcal for second packet and beef. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-udang","Maggi goreng udang","plate",540,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 90 kcal for prawns. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-sotong","Maggi goreng sotong","plate",550,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 100 kcal for squid. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-seafood","Maggi goreng seafood","plate",550,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 100 kcal for seafood. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-pattaya","Maggi goreng pattaya","plate",550,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 100 kcal for omelette. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-kambing","Maggi goreng kambing","plate",630,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 180 kcal for mutton. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-mamak","Maggi goreng mamak","plate",450,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg). Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-belacan","Maggi goreng belacan","plate",490,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 40 kcal for shrimp paste and oil. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-bandung","Maggi goreng bandung","plate",510,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 60 kcal for gravy/seasoning; exact recipe unknown. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-ladna","Maggi goreng ladna","plate",530,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 80 kcal for gravy. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-hong-kong","Maggi goreng hong kong","plate",530,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 80 kcal for sauce; exact recipe varies. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-hailam","Maggi goreng hailam","plate",520,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 70 kcal for gravy. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-kerabu","Maggi goreng kerabu","plate",500,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 50 kcal for herbs and seasoning. Recipe and plate size vary."],
 ["maggi","menu-maggi-campur-mee-goreng","Maggi campur mee goreng","plate",470,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 20 kcal for mixed noodles; recipe varies. Recipe and plate size vary."],
 ["maggi","menu-maggi-campur-kuetiow-goreng","Maggi campur kuetiow goreng","plate",480,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 30 kcal for mixed flat noodles; recipe varies. Recipe and plate size vary."],
 ["maggi","menu-maggi-campur-bihun-goreng","Maggi campur bihun goreng","plate",470,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 20 kcal for mixed vermicelli; recipe varies. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-basah","Maggi goreng basah","plate",510,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 60 kcal for wet gravy. Recipe and plate size vary."],
 ["maggi","menu-maggi-goreng-kungfu","Maggi goreng kungfu","plate",580,"Approx. 450 kcal base (one 77 g instant-noodle pack plus oil/egg) + 130 kcal for egg and gravy. Recipe and plate size vary."],
 ["bihun","menu-bihun-goreng-biasa","Bihun goreng biasa","plate",520,"Approx. 519 kcal base (300 g generic fried vermicelli). Recipe and plate size vary."],
 ["bihun","menu-bihun-goreng-tomyam","Bihun goreng tomyam","plate",570,"Approx. 519 kcal base (300 g generic fried vermicelli) + 50 kcal for tomyam seasoning. Recipe and plate size vary."],
 ["bihun","menu-bihun-goreng-telur-mata","Bihun goreng telur mata","plate",620,"Approx. 519 kcal base (300 g generic fried vermicelli) + 100 kcal for fried egg. Recipe and plate size vary."],
 ["bihun","menu-bihun-goreng-kampung","Bihun goreng kampung","plate",560,"Approx. 519 kcal base (300 g generic fried vermicelli) + 40 kcal for anchovy seasoning/oil. Recipe and plate size vary."],
 ["bihun","menu-bihun-goreng-ayam","Bihun goreng ayam","plate",640,"Approx. 519 kcal base (300 g generic fried vermicelli) + 120 kcal for chicken. Recipe and plate size vary."],
 ["bihun","menu-bihun-goreng-daging","Bihun goreng daging","plate",670,"Approx. 519 kcal base (300 g generic fried vermicelli) + 150 kcal for beef. Recipe and plate size vary."],
 ["bihun","menu-bihun-goreng-udang","Bihun goreng udang","plate",610,"Approx. 519 kcal base (300 g generic fried vermicelli) + 90 kcal for prawns. Recipe and plate size vary."],
 ["bihun","menu-bihun-goreng-sotong","Bihun goreng sotong","plate",620,"Approx. 519 kcal base (300 g generic fried vermicelli) + 100 kcal for squid. Recipe and plate size vary."],
 ["bihun","menu-bihun-goreng-seafood","Bihun goreng seafood","plate",620,"Approx. 519 kcal base (300 g generic fried vermicelli) + 100 kcal for seafood. Recipe and plate size vary."],
 ["bihun","menu-bihun-goreng-pattaya","Bihun goreng pattaya","plate",620,"Approx. 519 kcal base (300 g generic fried vermicelli) + 100 kcal for omelette. Recipe and plate size vary."],
 ["bihun","menu-bihun-goreng-bandung","Bihun goreng bandung","plate",580,"Approx. 519 kcal base (300 g generic fried vermicelli) + 60 kcal for gravy/seasoning; exact recipe unknown. Recipe and plate size vary."],
 ["bihun","menu-bihun-goreng-kambing","Bihun goreng kambing","plate",700,"Approx. 519 kcal base (300 g generic fried vermicelli) + 180 kcal for mutton. Recipe and plate size vary."],
 ["bihun","menu-bihun-goreng-mamak","Bihun goreng mamak","plate",520,"Approx. 519 kcal base (300 g generic fried vermicelli). Recipe and plate size vary."],
 ["bihun","menu-bihun-goreng-kerang","Bihun goreng kerang","plate",620,"Approx. 519 kcal base (300 g generic fried vermicelli) + 100 kcal for cockles. Recipe and plate size vary."],
 ["bihun","menu-bihun-goreng-hailam","Bihun goreng hailam","plate",590,"Approx. 519 kcal base (300 g generic fried vermicelli) + 70 kcal for gravy. Recipe and plate size vary."],
 ["bihun","menu-bihun-goreng-basah","Bihun goreng basah","plate",580,"Approx. 519 kcal base (300 g generic fried vermicelli) + 60 kcal for wet gravy. Recipe and plate size vary."],
 ["bihun","menu-bihun-goreng-kungfu","Bihun goreng kungfu","plate",650,"Approx. 519 kcal base (300 g generic fried vermicelli) + 130 kcal for egg and gravy. Recipe and plate size vary."],
 ["mee","menu-mee-goreng-biasa","Mee goreng biasa","plate",500,"Approx. 495 kcal base (300 g generic fried wheat noodles). Recipe and plate size vary."],
 ["mee","menu-mee-goreng-telur-mata","Mee goreng telur mata","plate",600,"Approx. 495 kcal base (300 g generic fried wheat noodles) + 100 kcal for fried egg. Recipe and plate size vary."],
 ["mee","menu-mee-goreng-ayam","Mee goreng ayam","plate",620,"Approx. 495 kcal base (300 g generic fried wheat noodles) + 120 kcal for chicken. Recipe and plate size vary."],
 ["mee","menu-mee-goreng-kampung","Mee goreng kampung","plate",540,"Approx. 495 kcal base (300 g generic fried wheat noodles) + 40 kcal for anchovy seasoning/oil. Recipe and plate size vary."],
 ["mee","menu-mee-goreng-daging","Mee goreng daging","plate",640,"Approx. 495 kcal base (300 g generic fried wheat noodles) + 150 kcal for beef. Recipe and plate size vary."],
 ["mee","menu-mee-goreng-udang","Mee goreng udang","plate",580,"Approx. 495 kcal base (300 g generic fried wheat noodles) + 90 kcal for prawns. Recipe and plate size vary."],
 ["mee","menu-mee-goreng-sotong","Mee goreng sotong","plate",600,"Approx. 495 kcal base (300 g generic fried wheat noodles) + 100 kcal for squid. Recipe and plate size vary."],
 ["mee","menu-mee-goreng-seafood","Mee goreng seafood","plate",600,"Approx. 495 kcal base (300 g generic fried wheat noodles) + 100 kcal for seafood. Recipe and plate size vary."],
 ["mee","menu-mee-goreng-pattaya","Mee goreng pattaya","plate",600,"Approx. 495 kcal base (300 g generic fried wheat noodles) + 100 kcal for omelette. Recipe and plate size vary."],
 ["mee","menu-mee-goreng-kambing","Mee goreng kambing","plate",680,"Approx. 495 kcal base (300 g generic fried wheat noodles) + 180 kcal for mutton. Recipe and plate size vary."],
 ["mee","menu-mee-goreng-mamak-ayam","Mee goreng mamak ayam","plate",620,"Approx. 495 kcal base (300 g generic fried wheat noodles) + 120 kcal for chicken. Recipe and plate size vary."],
 ["mee","menu-mee-goreng-tomyam","Mee goreng tomyam","plate",540,"Approx. 495 kcal base (300 g generic fried wheat noodles) + 50 kcal for tomyam seasoning. Recipe and plate size vary."],
 ["mee","menu-mee-goreng-hailam","Mee goreng hailam","plate",560,"Approx. 495 kcal base (300 g generic fried wheat noodles) + 70 kcal for gravy. Recipe and plate size vary."],
 ["mee","menu-mee-goreng-bandung","Mee goreng bandung","plate",560,"Approx. 495 kcal base (300 g generic fried wheat noodles) + 60 kcal for gravy/seasoning; exact recipe unknown. Recipe and plate size vary."],
 ["mee","menu-mee-campur-kuetiow-goreng","Mee campur kuetiow goreng","plate",520,"Approx. 495 kcal base (300 g generic fried wheat noodles) + 30 kcal for mixed flat noodles; recipe varies. Recipe and plate size vary."],
 ["mee","menu-mee-campur-bihun","Mee campur bihun","plate",520,"Approx. 495 kcal base (300 g generic fried wheat noodles) + 20 kcal for mixed vermicelli; recipe varies. Recipe and plate size vary."],
 ["mee","menu-mee-goreng-basah","Mee goreng basah","plate",560,"Approx. 495 kcal base (300 g generic fried wheat noodles) + 60 kcal for wet gravy. Recipe and plate size vary."],
 ["mee","menu-mee-goreng-pattaya-ayam","Mee goreng pattaya ayam","plate",720,"Approx. 495 kcal base (300 g generic fried wheat noodles) + 220 kcal for omelette and chicken. Recipe and plate size vary."],
 ["kuetiow","menu-kuetiow-goreng-biasa","Kuetiow goreng biasa","plate",570,"Approx. 567 kcal base (300 g generic fried flat rice noodles). Recipe and plate size vary."],
 ["kuetiow","menu-kuetiow-goreng-telur-mata","Kuetiow goreng telur mata","plate",670,"Approx. 567 kcal base (300 g generic fried flat rice noodles) + 100 kcal for fried egg. Recipe and plate size vary."],
 ["kuetiow","menu-kuetiow-goreng-ayam","Kuetiow goreng ayam","plate",690,"Approx. 567 kcal base (300 g generic fried flat rice noodles) + 120 kcal for chicken. Recipe and plate size vary."],
 ["kuetiow","menu-kuetiow-goreng-kampung","Kuetiow goreng kampung","plate",610,"Approx. 567 kcal base (300 g generic fried flat rice noodles) + 40 kcal for anchovy seasoning/oil. Recipe and plate size vary."],
 ["kuetiow","menu-kuetiow-goreng-daging","Kuetiow goreng daging","plate",720,"Approx. 567 kcal base (300 g generic fried flat rice noodles) + 150 kcal for beef. Recipe and plate size vary."],
 ["kuetiow","menu-kuetiow-goreng-udang","Kuetiow goreng udang","plate",660,"Approx. 567 kcal base (300 g generic fried flat rice noodles) + 90 kcal for prawns. Recipe and plate size vary."],
 ["kuetiow","menu-kuetiow-goreng-sotong","Kuetiow goreng sotong","plate",670,"Approx. 567 kcal base (300 g generic fried flat rice noodles) + 100 kcal for squid. Recipe and plate size vary."],
 ["kuetiow","menu-kuetiow-goreng-seafood","Kuetiow goreng seafood","plate",670,"Approx. 567 kcal base (300 g generic fried flat rice noodles) + 100 kcal for seafood. Recipe and plate size vary."],
 ["kuetiow","menu-kuetiow-goreng-pattaya","Kuetiow goreng pattaya","plate",670,"Approx. 567 kcal base (300 g generic fried flat rice noodles) + 100 kcal for omelette. Recipe and plate size vary."],
 ["kuetiow","menu-kuetiow-goreng-kambing","Kuetiow goreng kambing","plate",750,"Approx. 567 kcal base (300 g generic fried flat rice noodles) + 180 kcal for mutton. Recipe and plate size vary."],
 ["kuetiow","menu-kuetiow-goreng-kerang","Kuetiow goreng kerang","plate",670,"Approx. 567 kcal base (300 g generic fried flat rice noodles) + 100 kcal for cockles. Recipe and plate size vary."],
 ["kuetiow","menu-kuetiow-goreng-mamak","Kuetiow goreng mamak","plate",570,"Approx. 567 kcal base (300 g generic fried flat rice noodles). Recipe and plate size vary."],
 ["kuetiow","menu-kuetiow-goreng-kungfu","Kuetiow goreng kungfu","plate",700,"Approx. 567 kcal base (300 g generic fried flat rice noodles) + 130 kcal for egg and gravy. Recipe and plate size vary."],
 ["kuetiow","menu-kuetiow-goreng-hong-kong","Kuetiow goreng hong kong","plate",650,"Approx. 567 kcal base (300 g generic fried flat rice noodles) + 80 kcal for sauce; exact recipe varies. Recipe and plate size vary."],
 ["kuetiow","menu-kuetiow-goreng-tomyam","Kuetiow goreng tomyam","plate",620,"Approx. 567 kcal base (300 g generic fried flat rice noodles) + 50 kcal for tomyam seasoning. Recipe and plate size vary."],
 ["bihun","menu-bihun-campur-mee-goreng","Bihun campur mee goreng","plate",520,"300 g mixed fried noodle proxy with possible gravy; adjust for actual preparation."],
 ["kuetiow","menu-kuetiow-campur-mee-goreng","Kuetiow campur mee goreng","plate",530,"300 g mixed fried noodle proxy with possible gravy; adjust for actual preparation."],
 ["kuetiow","menu-kuetiow-campur-bihun-goreng","Kuetiow campur bihun goreng","plate",550,"300 g mixed fried noodle proxy with possible gravy; adjust for actual preparation."],
 ["kuetiow","menu-kuetiow-basah","Kuetiow basah","plate",630,"300 g mixed fried noodle proxy with possible gravy; adjust for actual preparation."],
 ["tomyam","menu-tomyam-daging","Tomyam daging","bowl (300 g)",210,"beef soup proxy; assumed restaurant bowl, rice separate."],
 ["tomyam","menu-tomyam-udang","Tomyam udang","bowl (300 g)",190,"prawn soup proxy; assumed restaurant bowl, rice separate."],
 ["tomyam","menu-tomyam-sotong","Tomyam sotong","bowl (300 g)",200,"squid soup proxy; assumed restaurant bowl, rice separate."],
 ["tomyam","menu-tomyam-cendawan-ayam","Tomyam cendawan ayam","bowl (300 g)",200,"chicken and mushroom soup proxy; assumed restaurant bowl, rice separate."],
 ["tomyam","menu-tomyam-sayur-campur","Tomyam sayur campur","bowl (300 g)",110,"mixed vegetable soup proxy; assumed restaurant bowl, rice separate."],
 ["tomyam","menu-tomyam-sayur","Tomyam sayur","bowl (300 g)",100,"vegetable soup proxy; assumed restaurant bowl, rice separate."],
 ["tomyam","menu-maggi-tomyam","Maggi tomyam","bowl",480,"Component estimate: instant noodles + tomyam broth; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-mee-tomyam","Mee tomyam","bowl",340,"Component estimate: wheat noodles + tomyam broth; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-kuetiow-tomyam","Kuetiow tomyam","bowl",330,"Component estimate: flat noodles + tomyam broth; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-mee-kuetiow-tomyam","Mee kuetiow tomyam","bowl",340,"Component estimate: mixed noodles + broth; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-mee-bihun-tomyam","Mee bihun tomyam","bowl",340,"Component estimate: mixed noodles + broth; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-bihun-kuetiow-tomyam","Bihun kuetiow tomyam","bowl",330,"Component estimate: mixed noodles + broth; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-maggi-tomyam-seafood","Maggi tomyam seafood","bowl",560,"Component estimate: instant noodles + seafood soup; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-mee-tomyam-seafood","Mee tomyam seafood","bowl",420,"Component estimate: wheat noodles + seafood soup; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-bihun-tomyam-seafood","Bihun tomyam seafood","bowl",410,"Component estimate: vermicelli + seafood soup; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-kuetiow-tomyam-seafood","Kuetiow tomyam seafood","bowl",410,"Component estimate: flat noodles + seafood soup; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-tomyam-campur-bihun","Tomyam campur bihun","bowl",420,"Component estimate: mixed-protein soup + vermicelli; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-tomyam-campur-mee","Tomyam campur mee","bowl",430,"Component estimate: mixed-protein soup + wheat noodles; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-tomyam-campur-maggi","Tomyam campur maggi","bowl",565,"Component estimate: mixed-protein soup + instant noodles; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-tomyam-campur-kuetiow","Tomyam campur kuetiow","bowl",420,"Component estimate: mixed-protein soup + flat noodles; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-tomyam-bihun-ayam","Tomyam bihun ayam","bowl",350,"Component estimate: chicken soup + vermicelli; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-tomyam-mee-ayam","Tomyam mee ayam","bowl",360,"Component estimate: chicken soup + wheat noodles; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-tomyam-maggi-ayam","Tomyam maggi ayam","bowl",495,"Component estimate: chicken soup + instant noodles; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-tomyam-kuetiow-ayam","Tomyam kuetiow ayam","bowl",350,"Component estimate: chicken soup + flat noodles; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-tomyam-daging-mee","Tomyam daging mee","bowl",410,"Component estimate: beef soup + wheat noodles; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-tomyam-bihun-daging","Tomyam bihun daging","bowl",400,"Component estimate: beef soup + vermicelli; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-tomyam-kuetiow-daging","Tomyam kuetiow daging","bowl",400,"Component estimate: beef soup + flat noodles; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["tomyam","menu-tomyam-daging-maggi","Tomyam daging maggi","bowl",555,"Component estimate: beef soup + instant noodles; noodle serving around 150 g cooked or one instant pack, broth/protein vary."],
 ["soups","menu-sup-kosong","Sup kosong","bowl (300 g)",40,"clear broth; rice not included."],
 ["soups","menu-sup-ayam","Sup ayam","bowl (300 g)",160,"150 g reference doubled; rice not included."],
 ["soups","menu-sup-daging","Sup daging","bowl (300 g)",180,"150 g reference doubled; rice not included."],
 ["soups","menu-sup-sotong","Sup sotong","bowl (300 g)",170,"squid broth proxy; rice not included."],
 ["soups","menu-sup-udang","Sup udang","bowl (300 g)",160,"prawn broth proxy; rice not included."],
 ["soups","menu-sup-sayur","Sup sayur","bowl (300 g)",100,"150 g vegetable soup reference doubled; rice not included."],
 ["soups","menu-sup-ekor","Sup ekor","bowl (300 g)",240,"150 g reference doubled; rice not included."],
 ["soups","menu-sup-campur","Sup campur","bowl (300 g)",220,"mixed protein broth proxy; rice not included."],
 ["soups","menu-sup-tulang","Sup tulang","bowl (300 g)",150,"150 g reference doubled; edible portion only; rice not included."],
 ["soups","menu-sup-lidah","Sup lidah","bowl (300 g)",240,"beef tongue soup proxy; rice not included."],
 ["soups","menu-sup-urat","Sup urat","bowl (300 g)",190,"beef tendon soup proxy; rice not included."],
 ["soups","menu-sup-rusuk","Sup rusuk","bowl (300 g)",240,"beef rib soup proxy; edible portion; rice not included."],
 ["soups","menu-sup-kambing","Sup kambing","bowl (300 g)",240,"mutton soup proxy; rice not included."],
 ["soups","menu-sup-gearbox","Sup gearbox","bowl (300 g)",290,"bone and marrow soup proxy; edible portion only; rice not included."],
 ["soups","menu-sup-babat","Sup babat","bowl (300 g)",170,"tripe soup proxy; rice not included."],
 ["soups","menu-mee-sup-thai","Mee sup thai","bowl",240,"wheat noodle soup proxy; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-kuetiow-sup-thai","Kuetiow sup thai","bowl",220,"flat noodle soup proxy; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-maggi-sup-thai","Maggi sup thai","bowl",390,"one instant pack and clear broth; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-bihun-sup-thai","Bihun sup thai","bowl",220,"vermicelli soup proxy; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-mee-campur-maggi-sup","Mee campur maggi sup","bowl",330,"mixed wheat and instant noodle soup; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-mee-campur-bihun-sup","Mee campur bihun sup","bowl",240,"mixed noodles and clear broth; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-maggi-campur-kuetiow-sup","Maggi campur kuetiow sup","bowl",330,"mixed instant and flat noodles; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-maggi-campur-bihun-sup","Maggi campur bihun sup","bowl",330,"mixed instant and vermicelli; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-kuetiow-campur-maggi-sup","Kuetiow campur maggi sup","bowl",330,"mixed flat and instant noodles; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-kuetiow-campur-bihun-sup","Kuetiow campur bihun sup","bowl",230,"mixed flat noodles and vermicelli; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-maggi-sup","Maggi sup","bowl",390,"one instant pack plus broth; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-maggi-sup-double","Maggi sup double","bowl",735,"two instant packs plus broth; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-maggi-sup-ayam","Maggi sup ayam","bowl",470,"one instant pack, chicken and broth; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-mee-sup-ayam","Mee sup ayam","bowl",350,"wheat noodles, chicken and broth; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-bihun-sup","Bihun sup","bowl",220,"vermicelli and broth; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-bihun-sup-ayam","Bihun sup ayam","bowl",340,"vermicelli, chicken and broth; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-bihun-sup-daging","Bihun sup daging","bowl",370,"vermicelli, beef and broth; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-kuetiow-sup-ayam","Kuetiow sup ayam","bowl",340,"flat noodles, chicken and broth; roughly one noodle portion, adjust for actual bowl."],
 ["soups","menu-kuetiow-sup-daging","Kuetiow sup daging","bowl",370,"flat noodles, beef and broth; roughly one noodle portion, adjust for actual bowl."],
 ["beef","menu-daging-goreng-kunyit","Daging goreng kunyit","portion (120 g)",290,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["beef","menu-daging-masak-halia","Daging masak halia","portion (120 g)",230,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["beef","menu-daging-masak-kicap","Daging masak kicap","portion (120 g)",250,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["beef","menu-daging-masak-manis","Daging masak manis","portion (120 g)",260,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["beef","menu-daging-cendawan","Daging cendawan","portion (120 g)",240,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["beef","menu-daging-masak-merah","Daging masak merah","portion (120 g)",260,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["beef","menu-daging-masak-paprik","Daging masak paprik","portion (120 g)",240,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["beef","menu-daging-masak-pedas","Daging masak pedas","portion (120 g)",250,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["beef","menu-daging-masak-cili-api","Daging masak cili api","portion (120 g)",260,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["beef","menu-daging-masak-berlada","Daging masak berlada","portion (120 g)",250,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["beef","menu-daging-masak-blackpepper","Daging masak blackpepper","portion (120 g)",250,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["beef","menu-daging-sambal-petai","Daging sambal petai","portion (120 g)",280,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["chicken","menu-ayam-goreng-tepung","Ayam goreng tepung","portion (120 g)",270,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["chicken","menu-ayam-masak-merah","Ayam masak merah","portion (120 g)",230,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["chicken","menu-ayam-goreng-kunyit","Ayam goreng kunyit","portion (120 g)",240,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["chicken","menu-ayam-masak-kicap","Ayam masak kicap","portion (120 g)",220,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["chicken","menu-ayam-cendawan","Ayam cendawan","portion (120 g)",200,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["chicken","menu-ayam-masak-manis","Ayam masak manis","portion (120 g)",230,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["chicken","menu-ayam-masak-halia","Ayam masak halia","portion (120 g)",180,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["chicken","menu-ayam-masak-pedas","Ayam masak pedas","portion (120 g)",220,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["chicken","menu-ayam-masak-paprik","Ayam masak paprik","portion (120 g)",200,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["chicken","menu-ayam-masak-halia-kicap","Ayam masak halia kicap","portion (120 g)",210,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["chicken","menu-ayam-masak-cili-api","Ayam masak cili api","portion (120 g)",220,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["chicken","menu-ayam-masak-berlada","Ayam masak berlada","portion (120 g)",220,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["chicken","menu-ayam-masak-blackpepper","Ayam masak blackpepper","portion (120 g)",230,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["chicken","menu-ayam-sambal-petai","Ayam sambal petai","portion (120 g)",250,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-sotong-masak-merah","Sotong masak merah","portion (120 g)",180,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-sotong-masak-pedas","Sotong masak pedas","portion (120 g)",170,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-sotong-masak-kicap","Sotong masak kicap","portion (120 g)",170,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-sotong-goreng-tepung","Sotong goreng tepung","portion (120 g)",240,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-sotong-masak-halia","Sotong masak halia","portion (120 g)",150,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-sotong-masak-paprik","Sotong masak paprik","portion (120 g)",160,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-sotong-goreng-kunyit","Sotong goreng kunyit","portion (120 g)",210,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-sotong-masak-manis","Sotong masak manis","portion (120 g)",180,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-sotong-masak-cili-api","Sotong masak cili api","portion (120 g)",190,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-sotong-masak-berlada","Sotong masak berlada","portion (120 g)",180,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-sotong-masak-blackpepper","Sotong masak blackpepper","portion (120 g)",180,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-sotong-sambal-petai","Sotong sambal petai","portion (120 g)",200,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-seafood-masak-paprik","Seafood masak paprik","portion (120 g)",190,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-seafood-goreng-kunyit","Seafood goreng kunyit","portion (120 g)",220,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-seafood-masak-cili-api","Seafood masak cili api","portion (120 g)",210,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-seafood-masak-manis","Seafood masak manis","portion (120 g)",200,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-seafood-masak-merah","Seafood masak merah","portion (120 g)",210,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-seafood-masak-pedas","Seafood masak pedas","portion (120 g)",200,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-seafood-masak-kicap","Seafood masak kicap","portion (120 g)",190,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["seafood","menu-seafood-masak-halia","Seafood masak halia","portion (120 g)",180,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["mixed","menu-campur-goreng-kunyit","Campur goreng kunyit","portion (120 g)",260,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["mixed","menu-campur-masak-cili-api","Campur masak cili api","portion (120 g)",260,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["mixed","menu-campur-masak-manis","Campur masak manis","portion (120 g)",250,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["mixed","menu-campur-masak-merah","Campur masak merah","portion (120 g)",260,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["mixed","menu-campur-masak-pedas","Campur masak pedas","portion (120 g)",250,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["mixed","menu-campur-masak-kicap","Campur masak kicap","portion (120 g)",240,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["mixed","menu-campur-masak-halia","Campur masak halia","portion (120 g)",220,"Approximate edible protein-and-sauce portion based on comparable MOH dishes; rice separate."],
 ["beef","menu-kerabu-daging","Kerabu daging","portion (120 g)",210,"Comparable protein-and-herb or sauce portion; rice separate."],
 ["chicken","menu-kerabu-ayam","Kerabu ayam","portion (120 g)",180,"Comparable protein-and-herb or sauce portion; rice separate."],
 ["seafood","menu-kerabu-sotong","Kerabu sotong","portion (120 g)",130,"Comparable protein-and-herb or sauce portion; rice separate."],
 ["seafood","menu-kerabu-seafood","Kerabu seafood","portion (120 g)",150,"Comparable protein-and-herb or sauce portion; rice separate."],
 ["mixed","menu-paprik-campur","Paprik campur","portion (120 g)",250,"Comparable protein-and-herb or sauce portion; rice separate."],
 ["vegetables","menu-sayur-campur","Sayur campur","portion (120 g)",120,"Two 60 g vegetable scoops; cooking oil, sauces and added protein vary."],
 ["vegetables","menu-kailan-ikan-masin","Kailan ikan masin","portion (120 g)",180,"Two 60 g vegetable scoops; cooking oil, sauces and added protein vary."],
 ["vegetables","menu-kailan-belacan","Kailan belacan","portion (120 g)",160,"Two 60 g vegetable scoops; cooking oil, sauces and added protein vary."],
 ["vegetables","menu-kangkung-belacan","Kangkung belacan","portion (120 g)",150,"Two 60 g vegetable scoops; cooking oil, sauces and added protein vary."],
 ["vegetables","menu-kangkung-ikan-masin","Kangkung ikan masin","portion (120 g)",160,"Two 60 g vegetable scoops; cooking oil, sauces and added protein vary."],
 ["vegetables","menu-kacang-panjang-goreng","Kacang panjang goreng","portion (120 g)",120,"Two 60 g vegetable scoops; cooking oil, sauces and added protein vary."],
 ["vegetables","menu-cendawan-goreng","Cendawan goreng","portion (120 g)",100,"Two 60 g vegetable scoops; cooking oil, sauces and added protein vary."],
 ["vegetables","menu-sayur-capcai","Sayur capcai","portion (120 g)",120,"Two 60 g vegetable scoops; cooking oil, sauces and added protein vary."],
 ["eggs","menu-telur-bistik-ayam","Telur bistik ayam","portion",280,"Omelette plus chicken and gravy; no rice included."],
 ["eggs","menu-telur-bistik-daging","Telur bistik daging","portion",320,"Omelette plus beef and gravy; no rice included."],
 ["eggs","menu-telur-bistik-sotong","Telur bistik sotong","portion",260,"Omelette plus squid and gravy; no rice included."],
 ["eggs","menu-telur-dadar-thai","Telur dadar thai","piece",130,"Omelette proxy; extra frying oil varies; no rice included."],
 ["eggs","menu-telur-mata-thai","Telur mata thai","piece (54 g)",102,"Fried egg reference; no rice included."],
 ["eggs","menu-telur-bungkus-ayam","Telur bungkus ayam","portion",400,"Egg wrap with chicken filling; side dish; no rice included."],
 ["eggs","menu-telur-bungkus-daging","Telur bungkus daging","portion",450,"Egg wrap with beef filling; side dish; no rice included."],
 ["eggs","menu-telur-bungkus-sotong","Telur bungkus sotong","portion",370,"Egg wrap with squid filling; side dish; no rice included."],
 ["eggs","menu-telur-goreng-thai","Telur goreng thai","piece (54 g)",102,"Fried egg reference; no rice included."],
 ["kandar","menu-nasi-putih-tambah","Nasi putih tambah","portion (225 g)",300,"Three rice scoops; rice separate except rice items."],
 ["kandar","menu-nasi-separuh","Nasi separuh","portion (75 g)",100,"One rice scoop; rice separate except rice items."],
 ["kandar","menu-ayam-bawang","Ayam bawang","piece (120 g)",260,"Fried chicken and onion proxy; rice separate except rice items."],
 ["kandar","menu-ayam-bawang-besar","Ayam bawang besar","piece (180 g)",390,"Larger fried chicken/onion proxy; rice separate except rice items."],
 ["kandar","menu-ayam-goreng","Ayam goreng","piece (120 g)",270,"Fried chicken reference; rice separate except rice items."],
 ["kandar","menu-ayam-madu","Ayam madu","piece (90 g)",240,"Honey fried chicken reference; rice separate except rice items."],
 ["kandar","menu-ayam-kari","Ayam kari","piece (120 g)",220,"Chicken curry with gravy proxy; rice separate except rice items."],
 ["kandar","menu-ayam-sambal","Ayam sambal","portion (115 g)",206,"Sambal chicken reference; rice separate except rice items."],
 ["kandar","menu-ayam-kicap","Ayam kicap","piece (90 g)",200,"Soy-sauce chicken reference; rice separate except rice items."],
 ["kandar","menu-ayam-lada-hitam","Ayam lada hitam","portion (120 g)",230,"Chicken with black pepper sauce proxy; rice separate except rice items."],
 ["kandar","menu-ayam-lemak","Ayam lemak","piece (90 g)",150,"Coconut chicken reference; rice separate except rice items."],
 ["kandar","menu-ayam-kurma","Ayam kurma","piece (90 g)",190,"Chicken kurma reference; rice separate except rice items."],
 ["kandar","menu-ayam-rendang","Ayam rendang","portion (120 g)",250,"Rendang chicken proxy; rice separate except rice items."],
 ["kandar","menu-ayam-65","Ayam 65","portion (120 g)",270,"Spiced fried chicken proxy; rice separate except rice items."],
 ["kandar","menu-hati-ayam","Hati ayam","portion (64 g)",176,"Chicken liver soy sauce proxy; rice separate except rice items."],
 ["kandar","menu-kambing","Kambing","portion (120 g)",300,"Mutton curry proxy; rice separate except rice items."],
 ["kandar","menu-daging","Daging","portion (180 g)",260,"Beef curry reference; rice separate except rice items."],
 ["kandar","menu-babat","Babat","portion (120 g)",180,"Tripe gravy proxy; rice separate except rice items."],
 ["kandar","menu-ikan-tenggiri","Ikan tenggiri","portion (100 g)",220,"Fish with curry/gravy proxy; rice separate except rice items."],
 ["kandar","menu-ikan-tenggiri-besar","Ikan tenggiri besar","portion (150 g)",330,"Larger edible fish portion; rice separate except rice items."],
 ["kandar","menu-ikan-kembung","Ikan kembung","portion (100 g)",200,"Mackerel cooked with oil proxy; rice separate except rice items."],
 ["kandar","menu-ikan-bawal","Ikan bawal","portion (100 g)",210,"Cooked pomfret reference proxy; rice separate except rice items."],
 ["kandar","menu-ikan-keli","Ikan keli","portion (100 g)",250,"Fried catfish proxy; rice separate except rice items."],
 ["kandar","menu-sotong-kecil","Sotong kecil","portion (80 g)",150,"Sambal squid proxy; rice separate except rice items."],
 ["kandar","menu-sotong-besar","Sotong besar","portion (140 g)",250,"Larger edible squid proxy; rice separate except rice items."],
 ["kandar","menu-telur-sotong","Telur sotong","portion (100 g)",180,"Squid roe/egg dish proxy; recipe unknown; rice separate except rice items."],
 ["kandar","menu-telur-rebus","Telur rebus","piece (50 g)",75,"Boiled egg reference; rice separate except rice items."],
 ["kandar","menu-telur-masin-1-biji","Telur masin 1 biji","piece (97 g)",190,"Salted egg reference; rice separate except rice items."],
 ["kandar","menu-telur-masin-separuh","Telur masin separuh","half egg (48 g)",95,"Half of whole salted egg reference; rice separate except rice items."],
 ["kandar","menu-telur-ikan","Telur ikan","portion (80 g)",170,"Fish roe dish proxy; recipe unknown; rice separate except rice items."],
 ["kandar","menu-telur-ikan-besar","Telur ikan besar","portion (120 g)",255,"Larger fish roe dish proxy; rice separate except rice items."],
 ["kandar","menu-telur-mata","Telur mata","piece (54 g)",102,"Fried egg reference; rice separate except rice items."],
 ["kandar","menu-ketam","Ketam","portion (100 g)",140,"Crab in chilli sauce, edible portion; rice separate except rice items."],
 ["kandar","menu-udang-kecil","Udang kecil","portion (40 g)",60,"Small prawns with sauce proxy; rice separate except rice items."],
 ["kandar","menu-udang-besar","Udang besar","portion (100 g)",150,"Large prawn edible portion proxy; rice separate except rice items."],
 ["briyani","menu-briyani-kosong","Briyani kosong","set",440,"250 g spiced rice proxy; cut size, ghee and gravy vary."],
 ["briyani","menu-briyani-ayam","Briyani ayam","set",660,"250 g rice + chicken gravy; cut size, ghee and gravy vary."],
 ["briyani","menu-briyani-kambing","Briyani kambing","set",740,"rice + mutton curry; cut size, ghee and gravy vary."],
 ["briyani","menu-briyani-daging","Briyani daging","set",700,"rice + beef curry; cut size, ghee and gravy vary."],
 ["briyani","menu-briyani-babat","Briyani babat","set",620,"rice + tripe; cut size, ghee and gravy vary."],
 ["briyani","menu-briyani-lambshank","Briyani lambshank","set",940,"rice + assumed 200 g edible lamb and gravy; cut size, ghee and gravy vary."],
 ["briyani","menu-lambshank-sahaja","Lambshank sahaja","portion",500,"assumed 200 g edible lamb and gravy; rice separate; cut size, ghee and gravy vary."],
 ["extras","menu-sayur","Sayur","scoop (60 g)",60,"Comparable cooked vegetables."],
 ["extras","menu-lada","Lada","spoon (10 g)",15,"Chilli condiment proxy; oil may increase calories."],
 ["extras","menu-bendi","Bendi","portion (60 g)",40,"Cooked okra estimate."],
 ["extras","menu-papadom","Papadom","piece",45,"Small fried crisp estimate."],
 ["extras","menu-kuah-kari","Kuah kari","spoon (10 g)",20,"Curry gravy reference."]
].map(row=>Object.freeze(row)));
// Drink names and availability from the supplied menu. The printed numbers are
// order codes, not nutrition. All calories use an editable 340 ml reference.
const HEALTH_DRINK_MENU_ROWS=Object.freeze([
 ["drinks","menu-drink-asam-boi","Asam boi","glass",70,"Sour plum/lime drink proxy with sugar; syrup amount varies.","both","normal"],
 ["drinks","menu-drink-bandung-cincau","Bandung cincau","glass",250,"Bandung reference plus an allowance for grass jelly.","iced","normal"],
 ["drinks","menu-drink-bandung-laici","Bandung laici","glass",260,"Bandung reference plus lychee in syrup.","iced","normal"],
 ["drinks","menu-drink-barli","Barli","glass",180,"Barley recipe proxy: 130 kcal/250 ml scaled; concentrations vary.","both","normal"],
 ["drinks","menu-drink-cincau","Cincau","glass",150,"Grass jelly drink reference about 108 kcal/250 ml scaled.","both","normal"],
 ["drinks","menu-drink-durian-belanda","Durian belanda","glass",160,"Soursop juice reference 117 kcal/250 ml scaled; cordial may differ.","both","unspecified"],
 ["drinks","menu-drink-halia-o","Halia O","glass",55,"Ginger infusion and sugar; estimate depends on sweetener.","both","normal"],
 ["drinks","menu-drink-halia-susu","Halia susu","glass",220,"Ginger milk tea-style reference, condensed milk varies.","both","normal"],
 ["drinks","menu-drink-halia-telur-puyuh","Halia telur puyuh","glass",110,"Sweet ginger infusion plus assumed quail eggs; recipe not known.","both","normal"],
 ["drinks","menu-drink-horlick","Horlick","glass",205,"Malted milk drink reference 150 kcal/250 ml scaled.","both","normal"],
 ["drinks","menu-drink-horlick-o","Horlick O","glass",135,"Malted powder diluted without milk; powder and sugar vary.","both","normal"],
 ["drinks","menu-drink-jagung","Jagung","glass",195,"Sweet corn drink proxy; MOH examples vary widely (60–256 kcal/250 ml).","iced","normal"],
 ["drinks","menu-drink-jagung-cincau","Jagung cincau","glass",225,"Corn drink plus grass jelly allowance.","iced","normal"],
 ["drinks","menu-drink-jagung-laici","Jagung laici","glass",235,"Corn drink plus lychee in syrup allowance.","iced","normal"],
 ["drinks","menu-drink-jagung-madu","Jagung madu","glass",245,"Corn drink plus honey allowance.","iced","normal"],
 ["drinks","menu-drink-jagung-madu-halia","Jagung madu halia","glass",250,"Corn drink plus honey and ginger; actual added honey varies.","iced","normal"],
 ["drinks","menu-drink-kopi","Kopi","glass",220,"Milk coffee reference 130 kcal/200 ml scaled.","both","normal"],
 ["drinks","menu-drink-kopi-ikhwan","Kopi IKHWAN","glass",220,"Milk coffee proxy; proprietary preparation not known.","both","normal"],
 ["drinks","menu-drink-kopi-ikhwan-durian","Kopi IKHWAN durian","glass",260,"Milk coffee plus illustrative durian flavour/mix allowance; recipe unknown.","iced","normal"],
 ["drinks","menu-drink-kopi-o","Kopi O","glass",100,"Sweet black coffee reference 60 kcal/200 ml scaled; O does not mean sugar-free.","both","normal"],
 ["drinks","menu-drink-lemon","Lemon","glass",30,"Lemon juice diluted reference 20 kcal/250 ml scaled; added sugar excluded.","both","none"],
 ["drinks","menu-drink-lemon-halia","Lemon halia","glass",55,"Lemon/ginger infusion plus sugar estimate.","hot","normal"],
 ["drinks","menu-drink-lemon-madu","Lemon madu","glass",95,"Lemon drink plus illustrative honey portion.","both","normal"],
 ["drinks","menu-drink-lemon-madu-halia","Lemon madu halia","glass",100,"Lemon, honey and ginger infusion estimate.","both","normal"],
 ["drinks","menu-drink-lemon-mint","Lemon mint","glass",55,"Lemon and mint drink with illustrative sweetener.","both","normal"],
 ["drinks","menu-drink-limau-nipis","Limau nipis","glass",45,"Lime water with sugar reference 31 kcal/250 ml scaled.","both","normal"],
 ["drinks","menu-drink-milo","Milo","glass",270,"Milo with milk reference 160 kcal/200 ml scaled.","both","normal"],
 ["drinks","menu-drink-milo-kosong","Milo kosong","glass",135,"Malt/cocoa powder with no added sugar estimate; powder itself contains calories. Milk may still be present.","both","none"],
 ["drinks","menu-drink-milo-o","Milo O","glass",130,"Milo without milk, 75 kcal/200 ml reference scaled.","both","normal"],
 ["drinks","menu-drink-nescafe","Nescafe","glass",220,"Instant coffee with milk reference 130 kcal/200 ml scaled.","both","normal"],
 ["drinks","menu-drink-nescafe-o","Nescafe O","glass",100,"Sweet black instant coffee reference 60 kcal/200 ml scaled.","both","normal"],
 ["drinks","menu-drink-neslo","Neslo","glass",265,"Coffee plus malt/cocoa milk drink proxy.","both","normal"],
 ["drinks","menu-drink-sirap","Sirap","glass",165,"Rose syrup drink reference about 118 kcal/240 ml scaled.","iced","normal"],
 ["drinks","menu-drink-sirap-bandung","Sirap bandung","glass",220,"Rose syrup and condensed milk reference 160 kcal/250 ml scaled.","iced","normal"],
 ["drinks","menu-drink-sirap-bandung-laici","Sirap bandung laici","glass",260,"Bandung with lychee in syrup; comparable recipe proxy.","iced","normal"],
 ["drinks","menu-drink-sirap-cincau","Sirap cincau","glass",195,"Rose syrup plus grass jelly allowance.","both","normal"],
 ["drinks","menu-drink-sirap-laici","Sirap laici","glass",205,"Rose syrup with lychee in syrup allowance.","iced","normal"],
 ["drinks","menu-drink-sirap-limau","Sirap limau","glass",120,"Sweet lime rose syrup reference 90 kcal/250 ml scaled.","iced","normal"],
 ["drinks","menu-drink-sirap-selasih","Sirap selasih","glass",165,"Basil-seed syrup reference 120 kcal/250 ml scaled.","iced","normal"],
 ["drinks","menu-drink-sunquick","Sunquick","glass",145,"Orange cordial proxy 105 kcal/240 ml scaled; dilution varies.","iced","normal"],
 ["drinks","menu-drink-susu","Susu","glass",205,"Prepared whole milk reference 150 kcal/250 ml scaled.","both","unspecified"],
 ["drinks","menu-drink-teh","Teh","glass",220,"Milk tea reference 130 kcal/200 ml scaled.","both","normal"],
 ["drinks","menu-drink-teh-halia","Teh halia","glass",225,"Milk tea with ginger; extra sweetener varies.","both","normal"],
 ["drinks","menu-drink-teh-halia-telur-puyuh","Teh halia telur puyuh","glass",260,"Milk tea plus assumed quail egg allowance; recipe unknown.","hot","normal"],
 ["drinks","menu-drink-teh-o","Teh O","glass",100,"Sweet black tea 60 kcal/200 ml scaled; no milk, not necessarily sugar-free.","both","normal"],
 ["drinks","menu-drink-teh-o-halia","Teh O halia","glass",105,"Black tea with ginger and sweetener proxy.","hot","normal"],
 ["drinks","menu-drink-teh-o-laici","Teh O laici","glass",140,"Black tea and lychee in syrup allowance.","both","normal"],
 ["drinks","menu-drink-teh-o-lemon","Teh O lemon","glass",165,"Sweet lemon tea reference 120 kcal/250 ml scaled.","both","normal"],
 ["drinks","menu-drink-teh-o-limau","Teh O limau","glass",120,"Black tea plus lime and sugar estimate.","both","normal"],
 ["drinks","menu-drink-teh-o-mint","Teh O mint","glass",105,"Black tea plus mint and sugar proxy.","hot","normal"],
 ["drinks","menu-drink-teh-tarik-berkat","Teh tarik (Berkat)","glass",165,"Milk tea reference 121 kcal/250 ml scaled; named preparation unknown.","hot","normal"],
 ["drinks","menu-drink-carrot-biasa","Carrot (biasa)","glass",90,"Carrot juice reference 65 kcal/250 ml scaled; dilution and sugar vary.","unspecified","unspecified"],
 ["drinks","menu-drink-carrot-susu","Carrot (susu)","glass",150,"Carrot drink plus illustrative milk allowance.","unspecified","unspecified"],
 ["drinks","menu-drink-fresh-oren-biasa","Fresh oren (biasa)","glass",175,"MyFCD fresh orange juice 51 kcal/100 ml scaled.","unspecified","unspecified"],
 ["drinks","menu-drink-fresh-oren-susu","Fresh oren (susu)","glass",235,"Orange juice plus illustrative milk allowance.","unspecified","unspecified"],
 ["drinks","menu-drink-epal-biasa","Epal (biasa)","glass",115,"Apple juice reference 84 kcal/250 ml scaled.","unspecified","unspecified"],
 ["drinks","menu-drink-epal-susu","Epal (susu)","glass",175,"Apple drink plus illustrative milk allowance.","unspecified","unspecified"],
 ["drinks","menu-drink-epal-asam-boi","Epal asam boi","glass",150,"Apple juice plus sour plum/sugar proxy.","unspecified","normal"],
 ["drinks","menu-drink-mangga-biasa","Mangga (biasa)","glass",130,"Mango juice dilution varies; generic fruit drink proxy, not measured.","unspecified","unspecified"],
 ["drinks","menu-drink-mangga-susu","Mangga (susu)","glass",190,"Mango drink plus illustrative milk allowance.","unspecified","unspecified"],
 ["drinks","menu-drink-tembikai-biasa","Tembikai (biasa)","glass",120,"Watermelon juice reference 90 kcal/250 ml scaled.","unspecified","unspecified"],
 ["drinks","menu-drink-tembikai-susu","Tembikai (susu)","glass",180,"Watermelon drink plus illustrative milk allowance.","unspecified","unspecified"],
 ["drinks","menu-drink-tembikai-laici","Tembikai laici","glass",160,"Watermelon drink with lychee in syrup allowance.","unspecified","normal"]
].map(row=>Object.freeze(row)));
const HEALTH_QUICK_RESTAURANT_COUNT=27;
const HEALTH_RESTAURANT_CATEGORIES=Object.freeze({
 mamak:"Mamak & meal sets","fried-rice":"Nasi goreng",maggi:"Maggi goreng",mee:"Mee goreng",bihun:"Bihun goreng",kuetiow:"Kuetiow goreng",tomyam:"Tomyam & seafood",soups:"Sup & noodle soup",chicken:"Chicken dishes",beef:"Beef dishes",seafood:"Sotong & seafood",mixed:"Mixed dishes",vegetables:"Vegetables",eggs:"Eggs",kandar:"Nasi kandar sides",briyani:"Briyani",extras:"Extras",drinks:"Drinks"
});
// Malaysia range: Active, Anggur, Mangga and Oren. 1 sachet is a fixed
// powder dose; water dilution does not change its base energy.
const HEALTH_JOSS_ROWS=Object.freeze([
 ...[["active","Active (Original)",11],["anggur","Anggur (Grape)",11],["mangga","Mangga (Mango)",11],["oren","Oren (Orange)",12]].flatMap(([id,name,kcal])=>[
 ["drinks","extra-joss-"+id,"Extra Joss "+name,"sachet",kcal,"Approximate 4 g sachet with water only; confirm local packet label. Caffeine: about 50 mg per sachet.","unspecified","none",kcal,0],
 ["drinks","extra-joss-"+id+"-susu","Extra Joss "+name+" susu (mamak)","sachet",kcal+227.5,"One sachet plus estimated 3.5 tablespoons (70 g) sweetened condensed milk; editable. Caffeine: about 50 mg per sachet.","unspecified","none",kcal,3.5]
 ])
].map(row=>Object.freeze(row)));
const HEALTH_RESTAURANT_FOODS=Object.freeze([
 ["mamak","roti-canai","Roti canai","piece (95 g)",301,"One plain roti; gravy separate."],
 ["mamak","roti-telur","Roti telur","piece (100 g)",320,"Egg roti; gravy separate."],
 ["mamak","capati-dhal","Capati with dhal","set",380,"One capati with mungbean gravy."],
 ["mamak","briyani","Nasi briyani with chicken curry","set",630,"Rice, chicken curry and dhal gravy."],
 ["mamak","nasi-lemak-ayam","Nasi lemak with fried chicken","plate",640,"Includes fried chicken."],
 ["mamak","mee-goreng","Mee goreng mamak","plate (170 g)",281,"Generic fried-noodle reference; larger oily plates can be much higher."],
 ["mamak","maggi-goreng","Maggi goreng","plate",450,"Illustrative estimate: instant noodles plus oil/egg."],
 ["mamak","kari-mee","Mee kari","bowl",529,"Curry noodle bowl."],
 ["mamak","nasi-kandar","Nasi kandar (rice + fried chicken + gravy)","set",500,"150 g rice, one fried chicken portion, two gravy spoons; extras separate."],
 ["mamak","roti-teh","Roti canai + teh tarik","set",441,"One plain roti and one glass of teh tarik."],
 ["tomyam","tomyam-campur","Tomyam campur","bowl (350 g)",220,"Mixed meat/seafood soup, rice separate."],
 ["tomyam","tomyam-seafood","Tomyam seafood","bowl (350 g)",220,"Mixed tomyam proxy; seafood and cooking method vary."],
 ["tomyam","tomyam-ayam","Tomyam ayam","small bowl (150 g)",75,"Chicken tomyam, rice separate."],
 ["kandar","nasi-putih","Nasi putih","portion (150 g)",200,"Two rice scoops."],
 ["eggs","telur-dadar","Telur dadar","piece (45 g)",100,"One omelette portion."],
 ["fried-rice","nasi-goreng","Nasi goreng","plate (330 g)",637,"Generic fried rice."],
 ["fried-rice","nasi-goreng-kampung","Nasi goreng kampung","plate",650,"Generic fried-rice proxy; adjust for anchovies, oil and egg."],
 ["fried-rice","nasi-goreng-seafood","Nasi goreng seafood","plate",650,"Generic fried-rice proxy; adjust for seafood and oil."],
 ["kuetiow","kuey-teow-goreng","Kuey teow goreng","plate",320,"Fried flat rice noodles."],
 ["bihun","bihun-goreng","Bihun goreng","plate (170 g)",294,"Generic fried rice vermicelli."],
 ["soups","kuey-teow-sup","Kuey teow sup","bowl",180,"Flat rice noodle soup."],
 ["seafood","ikan-tiga-rasa","Ikan masak tiga rasa","portion (100 g)",210,"Black pomfret reference; edible portion, not a whole large fish."],
 ["tomyam","tomyam-rice-egg","Tomyam seafood + rice + omelette","set",520,"350 g mixed-tomyam proxy, 150 g rice and 45 g omelette."],
 ["drinks","teh-tarik","Teh tarik","glass",140,"Sweet milk tea; sweetness varies."],
 ["drinks","kopi-ais","Kopi ais kurang manis","glass",120,"Illustrative milk-coffee estimate; amount of condensed milk varies."],
 ["drinks","teh-o-kosong","Teh O kosong","glass",0,"Unsweetened tea, no milk or sugar."],
 ["drinks","air-kosong","Air kosong","glass",0,"Plain water."],
 ...HEALTH_MENU_ROWS, ...HEALTH_DRINK_MENU_ROWS, ...HEALTH_JOSS_ROWS
].map(([category,id,name,unit,perUnitKcal,note,tempAvailability,sugarDefault,sachetBaseKcal,milkTbspDefault])=>Object.freeze({category,note,tempAvailability:tempAvailability||null,sugarDefault:sugarDefault||null,sachetBaseKcal:sachetBaseKcal??null,milkTbspDefault:milkTbspDefault??0,food:Object.freeze({id:"food-preset-"+id,name,unit,perUnitKcal})})));
function healthRestaurantPreset(id){return HEALTH_RESTAURANT_FOODS.find(p=>p.food.id===id)||null}
function healthRestaurantLabel(category){return HEALTH_RESTAURANT_CATEGORIES[category]||""}
function healthDrinkAvailabilityLabel(preset){return ({both:"Menu: hot or iced",hot:"Menu: hot only",iced:"Menu: iced only",unspecified:"Menu: temperature not specified"})[preset?.tempAvailability]||""}
function healthRestaurantNormalize(value){
 return String(value).toLowerCase().replace(/\bkg\.?\s+/g,"kampung ").replace(/kuey\s*teow|kway\s*teow|koay\s*teow|kuetiau|kuetiaw|kuetiow/g,"kuetiow").replace(/[^a-z0-9]+/g," ").trim();
}
function healthRestaurantSearch(search="",category="all"){
 const q=healthRestaurantNormalize(search).split(/\s+/).filter(Boolean);
 return HEALTH_RESTAURANT_FOODS.filter(p=>(category==="all"||p.category===category)&&q.every(word=>healthRestaurantNormalize(p.food.name+" "+p.food.unit).includes(word)));
}
let healthRestaurantPageLimit=30;
function renderHealthRestaurantLibrary(reset=true){
 const list=document.getElementById("healthRestaurantList");if(!list)return;
 if(reset)healthRestaurantPageLimit=30;
 const selected=document.getElementById("healthRestaurantCategory").value,search=document.getElementById("healthRestaurantSearch").value;
 const items=healthRestaurantSearch(search,selected);
 document.getElementById("healthRestaurantCount").textContent=items.length+" matching meals · showing "+Math.min(items.length,healthRestaurantPageLimit);
 list.innerHTML=items.length?items.slice(0,healthRestaurantPageLimit).map(({category,note,food,tempAvailability})=>'<div class="health-plan-item restaurant-preset-row"><div class="health-plan-copy"><span class="health-plan-label">'+lifeEscape(healthRestaurantLabel(category))+'</span><strong>'+lifeEscape(food.name)+'</strong><small>'+lifeEscape("About "+food.perUnitKcal+" kcal / "+food.unit)+'</small><small>'+lifeEscape(note)+'</small>'+(tempAvailability?'<small>'+lifeEscape(healthDrinkAvailabilityLabel({tempAvailability}))+'</small>':'')+'</div><div class="health-plan-actions"><button type="button" class="secondary" data-preset="'+lifeEscape(food.id)+'" onclick="openHealthPlanForm(null,this.dataset.preset)">Plan</button><button type="button" class="secondary" data-preset="'+lifeEscape(food.id)+'" onclick="openHealthMealForm(null,null,this.dataset.preset)">Log</button></div></div>').join(""):cfEmpty("No matching restaurant foods.");
 document.getElementById("healthRestaurantMore").classList.toggle("hidden",items.length<=healthRestaurantPageLimit);
}
function healthRestaurantMore(){healthRestaurantPageLimit+=30;renderHealthRestaurantLibrary(false)}
function openHealthRestaurantLibrary(){
 healthFoodDraft=null;
 const categories=Object.entries(HEALTH_RESTAURANT_CATEGORIES).map(([id,label])=>'<option value="'+lifeEscape(id)+'">'+lifeEscape(label)+'</option>').join("");
 cfShowModal("Restaurant meals",'<p class="small">'+HEALTH_RESTAURANT_FOODS.length+' Malaysian food and drink estimates. Reference portions and comparable recipes, not measured restaurant nutrition. Adjust for actual portion, oil, sauce and sweetness. Offline.</p><div class="field"><label for="healthRestaurantCategory">Category</label><select id="healthRestaurantCategory" onchange="renderHealthRestaurantLibrary()"><option value="all">All categories</option>'+categories+'</select></div><div class="field"><label for="healthRestaurantSearch">Search meals</label><input id="healthRestaurantSearch" oninput="renderHealthRestaurantLibrary()" placeholder="e.g. roti, tomyam, nasi"></div><p class="small" id="healthRestaurantCount"></p><div id="healthRestaurantList" class="cashflow-list"></div><button type="button" id="healthRestaurantMore" class="secondary full hidden" onclick="healthRestaurantMore()">Show more</button><button type="button" class="secondary full" onclick="cfCloseModal()">Done</button>');
 renderHealthRestaurantLibrary();
}
const HEALTH_DRINK_DEFAULT_ML=340;
const HEALTH_DRINK_TEMPERATURES=Object.freeze({"unspecified":"Not specified","hot":"Hot","iced":"Iced","room":"Room temperature"});
const HEALTH_DRINK_SUGARS=Object.freeze({"unspecified":"Not specified","none":"No added sugar","less":"Less sweet","normal":"Regular","extra":"Extra sweet"});
function healthDrinkVolumeValid(n){return Number.isInteger(n)&&n>=1&&n<=5000}
function healthDrinkScaledKcal(reference,ml){
 const cents=healthFoodDecimal(reference,2,100000);
 if(cents===null||!healthDrinkVolumeValid(ml))return null;
 const rounded=(BigInt(cents)*BigInt(ml)+170n)/340n;
 return rounded<=10000000n?Number(rounded)/100:null;
}
// Illustrative added sugar per 340 ml, not a measured restaurant recipe.
const HEALTH_DRINK_SUGAR_GRAMS=Object.freeze({none:0,less:4,normal:8,extra:12});
const HEALTH_CONDENSED_MILK_KCAL_PER_TBSP=65;
function healthDrinkSugarReference(base,referenceSugar,sugar,fixedVolume=null,milkTbsp=0){
 const cents=healthFoodDecimal(base,2,100000);
 if(cents===null||!Object.hasOwn(HEALTH_DRINK_SUGARS,referenceSugar)||!Object.hasOwn(HEALTH_DRINK_SUGARS,sugar))return null;
 const modeled=Object.hasOwn(HEALTH_DRINK_SUGAR_GRAMS,referenceSugar)&&Object.hasOwn(HEALTH_DRINK_SUGAR_GRAMS,sugar);
 const delta=modeled?4*(HEALTH_DRINK_SUGAR_GRAMS[sugar]-HEALTH_DRINK_SUGAR_GRAMS[referenceSugar]):0;
 let sugarCents=delta*100,milkCents=0;
 if(fixedVolume!==null){
  const milk=healthFoodDecimal(milkTbsp,2,20);
  if(!healthDrinkVolumeValid(fixedVolume)||milk===null)return null;
  sugarCents=Math.sign(sugarCents)*Number((BigInt(Math.abs(sugarCents))*BigInt(fixedVolume)+170n)/340n);
  milkCents=milk*HEALTH_CONDENSED_MILK_KCAL_PER_TBSP;
 }
 const adjusted=cents+sugarCents+milkCents;
 if(cents+sugarCents<0||adjusted>10000000)return null;
 return {baseReferenceKcal:cents/100,referenceKcal:adjusted/100,delta:sugarCents/100,milkKcal:milkCents/100,modeled};
}
function healthDrinkSugarDelta(d){
 if(!healthDrinkDetailsValid(d)||d.baseReferenceKcal===undefined)return null;
 if(d.basis==="sachet")return healthDrinkSugarReference(d.baseReferenceKcal,d.referenceSugar,d.sugar,d.volumeMl,d.milkTbsp)?.delta??null;
 const base=healthDrinkScaledKcal(d.baseReferenceKcal,d.volumeMl),actual=healthDrinkScaledKcal(d.referenceKcal,d.volumeMl);
 return base===null||actual===null?null:(Math.round(actual*100)-Math.round(base*100))/100;
}
function healthDrinkServingKcal(d){
 return d?.basis==="sachet"?(healthFoodDecimal(d.referenceKcal,2,100000)===null?null:d.referenceKcal):healthDrinkScaledKcal(d?.referenceKcal,d?.volumeMl);
}
function healthDrinkDetailsValid(d){
 if(!d||typeof d!=="object"||Array.isArray(d)||!healthDrinkVolumeValid(d.volumeMl)||typeof d.temperature!=="string"||typeof d.sugar!=="string"||!Object.hasOwn(HEALTH_DRINK_TEMPERATURES,d.temperature)||!Object.hasOwn(HEALTH_DRINK_SUGARS,d.sugar)||!(d.referenceKcal===null||typeof d.referenceKcal==="number"&&healthDrinkServingKcal(d)!==null))return false;
 const keys=Object.keys(d);
 if(keys.length===4&&["volumeMl","temperature","sugar","referenceKcal"].every(k=>Object.hasOwn(d,k)))return true;
 if(d.basis==="sachet"){
  if(keys.length!==8||!["volumeMl","temperature","sugar","referenceKcal","baseReferenceKcal","referenceSugar","basis","milkTbsp"].every(k=>Object.hasOwn(d,k))||typeof d.baseReferenceKcal!=="number"||typeof d.referenceSugar!=="string"||typeof d.milkTbsp!=="number"||d.referenceKcal===null)return false;
  const fixed=healthDrinkSugarReference(d.baseReferenceKcal,d.referenceSugar,d.sugar,d.volumeMl,d.milkTbsp);
  return !!fixed&&fixed.referenceKcal===d.referenceKcal;
 }
 if(keys.length!==6||!["volumeMl","temperature","sugar","referenceKcal","baseReferenceKcal","referenceSugar"].every(k=>Object.hasOwn(d,k))||typeof d.baseReferenceKcal!=="number"||typeof d.referenceSugar!=="string"||d.referenceKcal===null)return false;
 const computed=healthDrinkSugarReference(d.baseReferenceKcal,d.referenceSugar,d.sugar);
 return !!computed&&computed.referenceKcal===d.referenceKcal&&healthDrinkScaledKcal(d.baseReferenceKcal,d.volumeMl)!==null;
}
function healthDrinkDetailsMatch(record){
 const d=record.drinkDetails;
 return d===undefined||healthDrinkDetailsValid(d)&&(d.referenceKcal===null||healthFoodPortionValid(record.foodPortion)&&(d.basis!=="sachet"||record.foodPortion.unit==="sachet")&&healthDrinkServingKcal(d)===record.foodPortion.perUnitKcal);
}
function healthDrinkLabel(d){
 if(!healthDrinkDetailsValid(d))return "";
 const delta=healthDrinkSugarDelta(d);
 return [d.volumeMl+" ml per serving",d.temperature==="unspecified"?"":HEALTH_DRINK_TEMPERATURES[d.temperature],d.sugar==="unspecified"?"":HEALTH_DRINK_SUGARS[d.sugar],d.basis==="sachet"&&d.milkTbsp>0?d.milkTbsp+" tbsp condensed milk / sachet":"",delta!==null&&delta!==0?"Sugar estimate "+(delta>0?"+":"")+delta+" kcal / serving":""].filter(Boolean).join(" · ");
}
function healthDrinkOptions(values){return Object.entries(values).map(([v,label])=>'<option value="'+v+'">'+lifeEscape(label)+'</option>').join("")}
function healthDrinkSugarOptions(){
 return healthDrinkOptions(Object.fromEntries(Object.entries(HEALTH_DRINK_SUGARS).map(([value,label])=>[value,value==="unspecified"?label:label+" (~"+HEALTH_DRINK_SUGAR_GRAMS[value]+" g / 340 ml)"])));
}
function healthDrinkMarkup(prefix){
 return '<div class="field"><label class="health-drink-toggle"><input id="'+prefix+'IsDrink" type="checkbox"> Add drink details</label></div><div id="'+prefix+'DrinkFields" class="debt-form-grid hidden"><div class="field full-width"><label for="'+prefix+'DrinkVolume">Volume per serving (ml)</label><input id="'+prefix+'DrinkVolume" type="number" min="1" max="5000" step="1" value="340" disabled></div><div class="field"><label for="'+prefix+'DrinkTemp">Temperature</label><select id="'+prefix+'DrinkTemp">'+healthDrinkOptions(HEALTH_DRINK_TEMPERATURES)+'</select></div><div class="field"><label for="'+prefix+'DrinkSugar">Sugar level</label><select id="'+prefix+'DrinkSugar">'+healthDrinkSugarOptions()+'</select></div><div class="field full-width hidden" id="'+prefix+'DrinkReferenceField"><label for="'+prefix+'DrinkReferenceSugar">Sweetness included in the reference calories</label><select id="'+prefix+'DrinkReferenceSugar">'+healthDrinkSugarOptions()+'</select><small class="small">Change only if you know the reference estimate used a different sweetness.</small></div><div class="field full-width hidden" id="'+prefix+'DrinkMilkField"><label for="'+prefix+'DrinkMilkTbsp">Sweetened condensed milk (tablespoons per sachet)</label><input id="'+prefix+'DrinkMilkTbsp" type="number" min="0" max="20" step="0.01" value="0" disabled><small class="small">1 estimated tablespoon = 20 g ≈ 65 kcal. Enter 0 for plain water preparation. Actual spoon size varies.</small></div><p id="'+prefix+'DrinkNote" class="small full-width">Temperature and sweetness are recorded; adjust calories for the actual recipe. Drinks do not automatically add to the separate plain-water diary.</p></div>';
}
function healthDrinkPresetDefaults(preset){
 const id=preset?.food.id;
 return {volumeMl:HEALTH_DRINK_DEFAULT_ML,temperature:preset?.tempAvailability==="hot"||preset?.tempAvailability==="iced"?preset.tempAvailability:id==="food-preset-kopi-ais"?"iced":"unspecified",sugar:preset?.sugarDefault|| (id==="food-preset-teh-tarik"?"normal":id==="food-preset-kopi-ais"?"less":id==="food-preset-teh-o-kosong"||id==="food-preset-air-kosong"?"none":"unspecified")};
}
function healthDrinkPresetActive(draft){return healthFoodSelectedPreset(draft)?.category==="drinks"}
function healthDrinkFixedServing(draft){return healthFoodSelectedPreset(draft)?.sachetBaseKcal!=null}
function healthDrinkReset(draft,initial=false){
 const p=draft.prefix,check=document.getElementById(p+"IsDrink"),volume=document.getElementById(p+"DrinkVolume"),temp=document.getElementById(p+"DrinkTemp"),sugar=document.getElementById(p+"DrinkSugar");
 const preset=healthFoodSelectedPreset(draft),saved=(initial||draft.choice==="snapshot")?draft.savedDrink:null,d=healthDrinkDetailsValid(saved)?saved:healthDrinkPresetDefaults(preset),reference=document.getElementById(p+"DrinkReferenceSugar");
 check.checked=!!saved||preset?.category==="drinks";check.disabled=preset?.category==="drinks";
 volume.value=String(d.volumeMl);temp.value=d.temperature;sugar.value=d.sugar;
 reference.value=saved?(saved.referenceSugar??"unspecified"):d.sugar;
 document.getElementById(p+"DrinkMilkTbsp").value=String(saved?.milkTbsp??preset?.milkTbspDefault??0);
 reference.dispatchEvent(new Event("change",{bubbles:true}));temp.dispatchEvent(new Event("change",{bubbles:true}));sugar.dispatchEvent(new Event("change",{bubbles:true}));
}
function healthDrinkUpdate(draft){
 const p=draft.prefix,check=document.getElementById(p+"IsDrink"),fields=document.getElementById(p+"DrinkFields"),volume=document.getElementById(p+"DrinkVolume");
 if(!check||!fields||!volume)return;
 const active=check.checked;
 fields.classList.toggle("hidden",!active);volume.disabled=!active;volume.required=active;
 const preset=healthDrinkPresetActive(draft),referenceField=document.getElementById(p+"DrinkReferenceField"),reference=document.getElementById(p+"DrinkReferenceSugar");
 referenceField.classList.toggle("hidden",!active||!preset);reference.disabled=!active||!preset;
 const fixed=healthDrinkFixedServing(draft),milkField=document.getElementById(p+"DrinkMilkField"),milk=document.getElementById(p+"DrinkMilkTbsp");
 milkField.classList.toggle("hidden",!active||!fixed);milk.disabled=!active||!fixed;milk.required=active&&fixed;
 let note="Drink details only; your manual or saved-food calories stay unchanged.";
 if(preset){
  const ml=Number(volume.value),model=healthDrinkSugarReference(document.getElementById(p+"Estimate").value,reference.value,document.getElementById(p+"DrinkSugar").value,fixed?ml:null,fixed?milk.value:0);
  const base=model&&(fixed?model.baseReferenceKcal:healthDrinkScaledKcal(model.baseReferenceKcal,ml)),adjusted=model&&(fixed?model.referenceKcal:healthDrinkScaledKcal(model.referenceKcal,ml));
  if(!model||base===null||adjusted===null)note="Check the reference calories, sugar choices and volume. A reduction cannot exceed the reference calories.";
  else if(fixed){note="Per sachet: "+base+" kcal powder + "+model.milkKcal+" kcal condensed milk"+(model.modeled?" + "+model.delta+" kcal sugar adjustment":"; sugar adjustment unspecified")+" = "+adjusted+" kcal. Water volume does not change the powder or milk calories.";}
  else if(!model.modeled)note="Reference or selected sweetness is unspecified; no sugar adjustment. Choose both to estimate the difference.";
  else{const delta=(Math.round(adjusted*100)-Math.round(base*100))/100;note="Sugar adjustment: "+(delta>0?"+":"")+delta+" kcal per serving ("+base+" → "+adjusted+" kcal).";}
  note+=" Estimated added sugar per 340 ml: 0 / 4 / 8 / 12 g for none / less / regular / extra (4 kcal/g). Actual recipes vary; milk, syrup, powder and natural sugars may still contribute calories. Adjust the reference if needed.";
 }
 document.getElementById(p+"DrinkNote").textContent=note+" Drinks are not automatically counted in the plain-water diary.";
}
function healthDrinkRead(prefix,draft){
 const check=document.getElementById(prefix+"IsDrink");if(!check)return {details:null};
 if(!check.checked)return healthDrinkPresetActive(draft)?null:{details:null};
 const volumeMl=Number(document.getElementById(prefix+"DrinkVolume").value),temperature=document.getElementById(prefix+"DrinkTemp").value,sugar=document.getElementById(prefix+"DrinkSugar").value,scaled=healthDrinkPresetActive(draft),raw=scaled?healthFoodDecimal(document.getElementById(prefix+"Estimate").value,2,100000):null;
 if(scaled&&raw===null)return null;
 const details={volumeMl,temperature,sugar,referenceKcal:scaled?raw/100:null};
 if(scaled){
  const fixed=healthDrinkFixedServing(draft),milkRaw=fixed?healthFoodDecimal(document.getElementById(prefix+"DrinkMilkTbsp").value,2,20):0;
  if(milkRaw===null)return null;
  const milkTbsp=milkRaw/100,referenceSugar=document.getElementById(prefix+"DrinkReferenceSugar")?.value??"unspecified",model=healthDrinkSugarReference(raw/100,referenceSugar,sugar,fixed?volumeMl:null,milkTbsp);
  if(!model)return null;
  // Old records had no reference sweetness. Preserve their original total
  // on edit unless a reference baseline is explicitly chosen.
  details.referenceKcal=model.referenceKcal;
  if(fixed||draft.choice!=="snapshot"||draft.savedDrink?.baseReferenceKcal!==undefined||referenceSugar!=="unspecified"){
   details.baseReferenceKcal=model.baseReferenceKcal;details.referenceSugar=referenceSugar;
  }
  if(fixed){details.basis="sachet";details.milkTbsp=milkTbsp;}
 }
 return healthDrinkDetailsValid(details)?{details}:null;
}
let healthFoodDraft=null;
function healthFoodSelectOptions(draft,query){
 const selected=draft.choice,filtered=query.trim()?healthRestaurantSearch(query):HEALTH_RESTAURANT_FOODS.slice(0,HEALTH_QUICK_RESTAURANT_COUNT),visible=filtered.slice(0,40);
 const current=healthFoodSelectedPreset(draft);
 if(selected.startsWith("preset:")&&current&&!visible.some(p=>p.food.id===current.food.id))visible.unshift(current);
 return '<option value="">Manual entry</option>'+(draft.saved?'<option value="snapshot" '+(selected==="snapshot"?"selected":"")+'>Saved portion · '+lifeEscape(draft.saved.name)+'</option>':"")+draft.foods.map(e=>'<option value="'+lifeEscape(e.id)+'" '+(selected===e.id?"selected":"")+'>'+lifeEscape(e.name+" · "+e.perUnitKcal+" kcal / "+e.unit)+'</option>').join("")+visible.map(({food,category})=>'<option value="preset:'+lifeEscape(food.id)+'" '+(selected==="preset:"+food.id?"selected":"")+'>'+lifeEscape(healthRestaurantLabel(category)+" · "+food.name+" · ~"+food.perUnitKcal+" kcal / "+food.unit)+'</option>').join("");
}
function healthFoodPortionMarkup(prefix,diary,record,presetId=null){
 const foods=diary.foods||[],saved=healthFoodPortionValid(record?.foodPortion)?structuredClone(record.foodPortion):null,preset=healthRestaurantPreset(presetId),choice=saved?"snapshot":preset?"preset:"+preset.food.id:"";
 healthFoodDraft={prefix,foods:foods.map(e=>structuredClone(e)),saved,choice,form:null,savedDrink:healthDrinkDetailsValid(record?.drinkDetails)?structuredClone(record.drinkDetails):null};
 const options=healthFoodSelectOptions(healthFoodDraft,"");
 return '<div class="field"><label for="'+prefix+'PresetSearch">Find restaurant meals</label><input id="'+prefix+'PresetSearch" placeholder="Search '+HEALTH_RESTAURANT_FOODS.length+' presets (e.g. nasi goreng ayam)"><small id="'+prefix+'PresetSearchCount" class="small">Search all restaurant presets; common choices shown first.</small></div><div class="field"><label for="'+prefix+'SavedFood">Saved food, restaurant meal or manual entry</label><select id="'+prefix+'SavedFood">'+options+'</select><small class="small">Choose a reusable food or restaurant estimate. Restaurant portions vary; adjust the calories per unit if needed.</small></div><div class="field '+(choice?"":"hidden")+'" id="'+prefix+'PortionFields"><label for="'+prefix+'Quantity">Quantity <span id="'+prefix+'Unit">'+lifeEscape(saved?"("+saved.unit+")":"")+'</span></label><input id="'+prefix+'Quantity" type="number" min="0.001" max="1000" step="0.001" value="'+lifeEscape(saved?.quantity??1)+'"><div class="field hidden" id="'+prefix+'PresetFields"><label for="'+prefix+'Estimate">Estimated calories per unit (kcal)</label><input id="'+prefix+'Estimate" type="number" min="0" max="100000" step="0.01" disabled><small class="small" id="'+prefix+'PresetNote"></small></div><small class="small" id="'+prefix+'PortionResult"></small></div>'+healthDrinkMarkup(prefix);
}
function healthFoodBindPortion(prefix){
 const draft=healthFoodDraft,form=document.getElementById(prefix+"Form"),select=document.getElementById(prefix+"SavedFood"),quantity=document.getElementById(prefix+"Quantity"),estimate=document.getElementById(prefix+"Estimate");
 if(!draft||draft.prefix!==prefix||!form||!select||!quantity||!estimate)return;
 const resetEstimate=()=>{estimate.value=String(healthDrinkPresetActive(draft)&&draft.choice==="snapshot"&&draft.savedDrink?.referenceKcal!=null?(draft.savedDrink.baseReferenceKcal??draft.savedDrink.referenceKcal):(healthFoodSelectedPreset(draft)?.sachetBaseKcal??healthFoodSelected(draft)?.perUnitKcal??""))};
 draft.form=form;select.addEventListener("change",()=>{draft.choice=select.value;quantity.value=draft.choice==="snapshot"?String(draft.saved.quantity):"1";resetEstimate();healthDrinkReset(draft);healthFoodUpdatePortion(draft)});
 const search=document.getElementById(prefix+"PresetSearch"),result=document.getElementById(prefix+"PresetSearchCount");
 search.addEventListener("input",()=>{const query=search.value.trim(),matches=query?healthRestaurantSearch(query):null;select.innerHTML=healthFoodSelectOptions(draft,query);select.value=draft.choice;if(typeof lifeSelectSync==="function")lifeSelectSync(select);result.textContent=matches?matches.length+" matches"+(matches.length>40?" · refine search to see more":""):"Search all restaurant presets; common choices shown first."});
 quantity.addEventListener("input",()=>healthFoodUpdatePortion(draft));estimate.addEventListener("input",()=>healthFoodUpdatePortion(draft));
 for(const id of ["IsDrink","DrinkVolume","DrinkTemp","DrinkSugar","DrinkReferenceSugar","DrinkMilkTbsp"]){const el=document.getElementById(prefix+id);el.addEventListener(["DrinkVolume","DrinkMilkTbsp"].includes(id)?"input":"change",()=>healthFoodUpdatePortion(draft))}
 resetEstimate();healthDrinkReset(draft,true);healthFoodUpdatePortion(draft);
}
function healthFoodSelected(draft){
 if(draft.choice==="snapshot")return draft.saved?{id:draft.saved.foodId,name:draft.saved.name,unit:draft.saved.unit,perUnitKcal:draft.saved.perUnitKcal}:null;
 if(draft.choice.startsWith("preset:"))return healthRestaurantPreset(draft.choice.slice(7))?.food||null;
 return draft.foods.find(e=>e.id===draft.choice)||null;
}
function healthFoodSelectedPreset(draft){
 if(draft.choice.startsWith("preset:"))return healthRestaurantPreset(draft.choice.slice(7));
 if(draft.choice==="snapshot"&&draft.saved)return healthRestaurantPreset(draft.saved.foodId);
 return null;
}
function healthFoodUpdatePortion(draft){
 if(healthFoodDraft!==draft||!draft.form?.isConnected)return;
 const prefix=draft.prefix,food=healthFoodSelected(draft),preset=healthFoodSelectedPreset(draft),name=document.getElementById(prefix+"Food"),kcal=document.getElementById(prefix+"Kcal"),qty=document.getElementById(prefix+"Quantity"),fields=document.getElementById(prefix+"PortionFields"),estimate=document.getElementById(prefix+"Estimate");
 healthDrinkUpdate(draft);fields.classList.toggle("hidden",!food);qty.disabled=!food;name.readOnly=!!food;kcal.readOnly=!!food;
 document.getElementById(prefix+"PresetFields").classList.toggle("hidden",!preset);estimate.disabled=!preset;estimate.required=!!preset;
 if(!food)return;
 const drink=healthDrinkPresetActive(draft);document.querySelector('label[for="'+prefix+'Estimate"]').textContent=drink?(healthDrinkFixedServing(draft)?"Reference powder calories per sachet (kcal)":"Reference calories per 340 ml (kcal)"):"Estimated calories per unit (kcal)";
 const drinkDetails=drink?healthDrinkRead(prefix,draft):null;
 const perUnit=drink?drinkDetails?healthDrinkServingKcal(drinkDetails.details):null:preset?estimate.value:food.perUnitKcal,total=perUnit===null?null:healthFoodCalories(perUnit,qty.value);
 name.value=food.name;kcal.value=total===null?"":String(total);
 document.getElementById(prefix+"Unit").textContent=drink?(healthDrinkFixedServing(draft)?"(sachets)":"(servings)"):"("+food.unit+")";
 document.getElementById(prefix+"PresetNote").textContent=preset?"Estimate only. "+preset.note+(healthDrinkAvailabilityLabel(preset)?" "+healthDrinkAvailabilityLabel(preset)+".":""):"";
 document.getElementById(prefix+"PortionResult").textContent=total===null?"Enter valid calories and a positive quantity (up to 1000 units).":perUnit+" kcal × "+qty.value+" = "+total+" kcal (nearest whole kcal).";
}
function healthFoodReadPortion(prefix){
 const draft=healthFoodDraft,select=document.getElementById(prefix+"SavedFood");
 if(!select)return {portion:null,source:null,drink:null};
 if(!draft||draft.prefix!==prefix||!draft.form?.isConnected||select.value!==draft.choice)return null;
 const drink=healthDrinkRead(prefix,draft);if(!drink)return null;
 if(!select.value)return {portion:null,source:null,drink:drink.details};
 const food=healthFoodSelected(draft),preset=healthFoodSelectedPreset(draft),qty=document.getElementById(prefix+"Quantity")?.value;
 const raw=preset?healthFoodDecimal(document.getElementById(prefix+"Estimate")?.value,2,100000):food?healthFoodDecimal(food.perUnitKcal,2,100000):null;
 const perUnit=healthDrinkPresetActive(draft)?drink.details&&healthDrinkServingKcal(drink.details):raw===null?null:raw/100;
 if(!food||perUnit===null||healthFoodCalories(perUnit,qty)===null)return null;
 const portion={foodId:food.id,name:food.name,unit:food.unit,perUnitKcal:perUnit,quantity:Number(qty)};
 return {portion,source:draft.choice==="snapshot"||draft.choice.startsWith("preset:")?null:food,drink:drink.details};
}
function healthFoodSourceUnchanged(food,diary){
 return !food||JSON.stringify(diary.foods?.find(x=>x.id===food.id))===JSON.stringify(food);
}
function healthFoodApplySnapshot(record,portion,drink=null){
 if(portion)record.foodPortion=portion;else delete record.foodPortion;
 if(drink)record.drinkDetails=drink;else delete record.drinkDetails;
 return record;
}
function renderHealthFoodLibrary(){
 const list=document.getElementById("healthFoodLibraryList");if(!list)return;
 const search=document.getElementById("healthFoodLibrarySearch").value.trim().toLowerCase(),foods=(healthDiaryLoad().foods||[]).filter(e=>(e.name+" "+e.unit).toLowerCase().includes(search)).sort((a,b)=>a.name.localeCompare(b.name));
 list.innerHTML=foods.length?foods.map(e=>'<div class="health-plan-item"><div class="health-plan-copy"><strong>'+lifeEscape(e.name)+'</strong><small>'+lifeEscape(e.perUnitKcal+" kcal per "+e.unit)+'</small></div><button type="button" class="secondary" data-food-id="'+lifeEscape(e.id)+'" onclick="editHealthSavedFood(this.dataset.foodId)">Edit</button><button type="button" class="secondary" data-food-id="'+lifeEscape(e.id)+'" onclick="deleteHealthSavedFood(this.dataset.foodId)">Remove</button></div>').join(""):cfEmpty(search?"No matching foods.":"Add a food you eat often.");
}
function openHealthFoodLibrary(){
 healthFoodDraft=null;
 cfShowModal("My foods",'<p class="small">Your reusable calorie estimates, stored only on this device. Set the calories for one chosen unit (egg, cup, serving, etc.). Editing or deleting a saved food never changes older meals.</p><div class="field"><label for="healthFoodLibrarySearch">Find a food</label><input id="healthFoodLibrarySearch" oninput="renderHealthFoodLibrary()" placeholder="Search saved foods"></div><button type="button" class="primary full" onclick="editHealthSavedFood()">＋ Add food</button><div id="healthFoodLibraryList" class="cashflow-list"></div><button type="button" class="secondary full" onclick="cfCloseModal()">Done</button>');
 renderHealthFoodLibrary();
}
async function editHealthSavedFood(id=null){
 const old=id?healthDiaryLoad().foods.find(e=>e.id===String(id)):null;
 if(id&&!old)return lifeToast("Saved food is no longer available.");
 const values=await lifeAskForm(id?"Edit saved food":"Add saved food",[
  {label:"Food / drink name",required:true,value:old?.name||"",placeholder:"e.g. Boiled egg"},
  {label:"One unit",required:true,value:old?.unit||"",placeholder:"e.g. egg, cup, serving"},
  {label:"Calories per unit (kcal)",type:"number",min:0,step:"0.01",required:true,value:old?.perUnitKcal??"",placeholder:"e.g. 70"}
 ],"Save");
 if(!values||!document.getElementById("healthFoodLibraryList")?.isConnected)return;
 const n=healthFoodDecimal(values[2],2,100000),food={id:old?.id||("food-"+(globalThis.crypto?.randomUUID?.()||Date.now()+"-"+Math.random().toString(36).slice(2))),name:values[0].trim(),unit:values[1].trim(),perUnitKcal:n===null?null:n/100};
 if(!healthFoodValid(food))return lifeToast("Enter a name, serving unit and valid calorie amount.");
 if(healthManualMutation(["foods"],diary=>{
  if(old){const i=diary.foods.findIndex(e=>e.id===old.id);if(i<0||JSON.stringify(diary.foods[i])!==JSON.stringify(old)){lifeToast("Saved food changed. Reopen it to review.");return false}diary.foods[i]=food}
  else{if(diary.foods.length>=500){lifeToast("Food library is full. Remove an unused food first.");return false}diary.foods.push(food)}
 })){renderHealthFoodLibrary();lifeToast("Saved food updated.")}
}
async function deleteHealthSavedFood(id){
 const old=healthDiaryLoad().foods.find(e=>e.id===String(id));if(!old)return;
 if(!await lifeConfirm("Remove "+old.name+" from My foods? Your existing meal plans and logged portions will stay unchanged.","Remove saved food?"))return;
 if(!document.getElementById("healthFoodLibraryList")?.isConnected)return;
 if(healthManualMutation(["foods"],diary=>{const item=diary.foods.find(e=>e.id===old.id);if(!item||JSON.stringify(item)!==JSON.stringify(old)){lifeToast("Saved food changed. Reopen the library.");return false}diary.foods=diary.foods.filter(e=>e.id!==old.id)})){renderHealthFoodLibrary();lifeToast("Saved food removed.")}
}
function healthDiaryLoad(){
 try{
  const raw=JSON.parse(storageGet(HEALTH_DIARY_KEY)||"{}"),data=raw&&typeof raw==="object"&&!Array.isArray(raw)?raw:{},entries=Array.isArray(data.entries)?data.entries:[];
  return {...data,target:Number.isFinite(data.target)&&data.target>0?data.target:null,entries:entries.filter(e=>e&&typeof e.id==="string"&&lifeValidDate(e.date)&&typeof e.food==="string"&&Number.isFinite(e.kcal)&&e.kcal>=0&&healthFoodPortionMatches(e)),foods:Array.isArray(data.foods)?data.foods.filter(healthFoodValid):[],plans:Array.isArray(data.plans)?data.plans.filter(healthPlanValid):[],workouts:Array.isArray(data.workouts)?data.workouts.filter(healthWorkoutValid):[],water:Array.isArray(data.water)?data.water.filter(healthWaterValid):[],waterTarget:healthWaterTargetValid(data.waterTarget)?data.waterTarget:null,weights:Array.isArray(data.weights)?data.weights.filter(healthWeightValid):[],steps:healthStepMerge([],Array.isArray(data.steps)?data.steps:[]),vitals:healthVitalMerge([],Array.isArray(data.vitals)?data.vitals:[]),sleep:healthSleepMerge([],Array.isArray(data.sleep)?data.sleep:[]),watchSports:healthSportsMerge([],Array.isArray(data.watchSports)?data.watchSports:[])};
 }catch(e){return {target:null,entries:[],foods:[],plans:[],workouts:[],water:[],waterTarget:null,weights:[],steps:[],vitals:[],sleep:[],watchSports:[]}}
}
function healthDiarySave(data){
 if(!storageSet(HEALTH_DIARY_KEY,JSON.stringify(data))){lifeToast("Could not save your diary. Check device storage.");return false}
 return true;
}
/* Manual health actions write only their declared fields. Display views
 * may filter damaged history for rendering; never persist that projection. */
function healthManualFieldValid(field,value){
 const validators={entries:e=>e&&typeof e.id==="string"&&e.id.length>0&&lifeValidDate(e.date)&&typeof e.food==="string"&&Number.isFinite(e.kcal)&&e.kcal>=0&&(e.meal==null||typeof e.meal==="string")&&healthFoodPortionMatches(e),foods:e=>healthFoodValid(e),plans:healthPlanValid,workouts:healthWorkoutValid,water:healthWaterValid,weights:healthWeightValid};
 if(field==="target")return value===null||Number.isFinite(value)&&value>0;
 if(field==="waterTarget")return value===null||healthWaterTargetValid(value);
 if(field==="foods")return healthFoodListValid(value);
 const valid=validators[field];
 return !!valid&&Array.isArray(value)&&value.every(valid)&&new Set(value.map(r=>r.id)).size===value.length&&(field!=="weights"||new Set(value.map(r=>r.date)).size===value.length);
}
/* Synchronize two local records only for a changed weight log. Validate and
 * compare both before committing; restore only our own values on failure.
 * Web Storage is not a cross-document transaction, so never overwrite a
 * divergent value in recovery or claim success without exact readback. */
function healthLatestWeight(weights,today=lifeDateToday()){
 return weights.filter(w=>healthWeightValid(w)&&w.date<=today).reduce((latest,w)=>!latest||w.date>latest.date?w:latest,null);
}
function healthWriteWeightProfile(raw,diary){
 const latest=healthLatestWeight(diary.weights);
 if(!latest){watchWriteVerified(raw,diary,true);return}
 const ls=window.localStorage,profileRaw=ls.getItem(KEY_PROFILE),profile=profileRaw===null?{}:JSON.parse(profileRaw);
 if(!profile||typeof profile!=="object"||Array.isArray(profile))throw Error("profile needs review");
 const nextProfile=JSON.stringify({...profile,weight:String(latest.kg)}),nextDiary=JSON.stringify(diary),pairs=[[KEY_PROFILE,profileRaw,nextProfile],[HEALTH_DIARY_KEY,raw,nextDiary]],attempted=[];
 const matches=(key,value)=>ls.getItem(key)===value;
 try{
  if(storageGet(KEY_LOGIN)!=="true"||pairs.some(([key,previous])=>!matches(key,previous)))throw Error("weight records changed");
  for(const [key,previous,next] of pairs){
   if(previous===next)continue;
   if(storageGet(KEY_LOGIN)!=="true"||!matches(key,previous))throw Error("weight records changed");
   attempted.push([key,previous,next]);
   ls.setItem(key,next);
   if(!matches(key,next))throw Error("weight write unconfirmed");
  }
  if(pairs.some(([key,,next])=>!matches(key,next)))throw Error("weight write unconfirmed");
 }catch(error){
  // Undo only our exact bytes; leave concurrently changed records untouched.
  for(const [key,previous,next] of attempted.reverse())try{
   if(matches(key,next)){if(previous===null)ls.removeItem(key);else ls.setItem(key,previous)}
  }catch(rollbackError){}
  throw error;
 }
}
function healthManualMutation(fields,mutate){
 if(storageGet(KEY_LOGIN)!=="true")return false;
 if(lifeSaveBusy){lifeToast("Finish the current save or backup first.");return false}
 lifeSaveBusy=true;
 try{
  const {raw,data}=autoWatchLocalDiary(),draft={},prior={};
  for(const field of new Set(fields)){
   const value=Object.hasOwn(data,field)?data[field]:["target","waterTarget"].includes(field)?null:[];
   if(!healthManualFieldValid(field,value)){lifeToast("Saved "+field+" records need review. No records changed.");return false}
   prior[field]=JSON.stringify(value);
   draft[field]=JSON.parse(prior[field]);
  }
  if(mutate(draft)===false)return false;
  let changed=false;
  for(const field of Object.keys(prior)){
   if(!healthManualFieldValid(field,draft[field])){lifeToast("The edited "+field+" records could not be validated. No records changed.");return false}
   if(JSON.stringify(draft[field])!==prior[field]){data[field]=draft[field];changed=true}
  }
  if(changed&&Object.hasOwn(prior,"weights")&&JSON.stringify(draft.weights)!==prior.weights)healthWriteWeightProfile(raw,data);
  else watchWriteVerified(raw,data,changed);
  return true;
 }catch(e){lifeToast("Could not confirm this diary save. Refresh and check your records.");return false}
 finally{lifeSaveBusy=false}
}
function healthDiaryChooseDate(){
 const input=document.getElementById("healthDiaryDate"),date=input.dataset.lifeDateValue??input.value;
 if(healthSetDiaryDay(date))renderHealthDiary()
}
function healthDiaryShift(days){
 if(lifeCanRefreshLocalCalendar())healthUpdateCalendarClock();
 if(healthSetDiaryDay(plannerPlusDays(healthDiaryDay,days)))renderHealthDiary();
}
/* Diary preview is intentionally read-only; edits occur in full history. */
function healthMealSorted(entries){
 // The existing schema is date-only. Preserve insertion order as the
 // same-day ordering (latest appended first), with no invented clock times.
 return entries.slice().reverse().sort((a,b)=>b.date.localeCompare(a.date));
}
function healthMealPreview(entries,date){return healthMealSorted(entries.filter(e=>e.date===date)).slice(0,5)}
function healthMealHistoryFilter(entries,query="",type="all",date=null){
 const q=String(query).trim().toLowerCase();
 return healthMealSorted(entries).filter(e=>(!date||e.date===date)&&(type==="all"||(e.meal||"Other")===type)&&([e.food,e.meal,e.date,healthPlanLoggedDate(e.date)].join(" ").toLowerCase().includes(q)));
}
function healthMealRowMarkup(e,editable=false,showDate=false){
 const body='<span><strong>'+lifeEscape(e.food)+'</strong><small>'+lifeEscape((showDate?healthPlanLoggedDate(e.date)+" · ":"")+(e.meal||"Other"))+(e.foodPortion?" · "+lifeEscape(healthFoodPortionLabel(e.foodPortion)):"")+(e.drinkDetails?" · "+lifeEscape(healthDrinkLabel(e.drinkDetails)):"")+'</small></span><strong>'+Math.round(e.kcal).toLocaleString("en-MY")+' kcal</strong>';
 return editable?'<button type="button" class="health-diary-entry" data-entry-id="'+lifeEscape(e.id)+'" onclick="healthMealHistoryOpen(this.dataset.entryId)">'+body+'</button>':'<div class="health-diary-entry health-diary-preview-row">'+body+'</div>';
}
let healthMealHistoryLimit=50,healthMealHistoryReviews=new Map();
function openHealthMealHistory(){
 if(storageGet(KEY_LOGIN)!=="true"||!lifeFeatureEnabled("nutrition"))return;
 if(typeof setHealthTab==="function")setHealthTab("nutrition");
 document.getElementById("healthMealHistorySearch").value="";
 document.getElementById("healthMealHistoryDateFilter").value="all";
 document.getElementById("healthMealHistoryTypeFilter").value="all";
 if(typeof lifeSelectSync==="function"){lifeSelectSync(document.getElementById("healthMealHistoryDateFilter"));lifeSelectSync(document.getElementById("healthMealHistoryTypeFilter"))}
 healthMealHistoryLimit=50;showScreen("healthMealHistoryScreen");
}
function closeHealthMealHistory(){
 if(activeScreenId!=="healthMealHistoryScreen")return;
 if(history.state?.mealHistoryReturn){history.back();return}
 setHealthTab("nutrition");showScreen("healthScreen");
 document.getElementById("healthDiaryHistoryButton")?.focus({preventScroll:true});
}
function healthMealHistoryFilterChanged(){healthMealHistoryLimit=50;renderHealthMealHistory()}
function healthMealHistoryShowMore(){healthMealHistoryLimit+=50;renderHealthMealHistory()}
function renderHealthMealHistory(diary=healthDiaryLoad()){
 const list=document.getElementById("healthMealHistoryList");if(!list)return;
 const search=document.getElementById("healthMealHistorySearch").value,kind=document.getElementById("healthMealHistoryTypeFilter").value,filter=document.getElementById("healthMealHistoryDateFilter").value,date=filter==="day"?healthDiaryDay:null;
 const all=healthMealHistoryFilter(diary.entries,search,kind,date),visible=all.slice(0,healthMealHistoryLimit);
 healthMealHistoryReviews=new Map();
 for(const e of visible)healthMealHistoryReviews.set(e.id,healthMealHistoryReviews.has(e.id)?null:JSON.stringify(e));
 list.innerHTML=visible.length?visible.map(e=>healthMealRowMarkup(e,true,true)).join(""):cfEmpty("No matching logged meals.");
 document.getElementById("healthMealHistoryCaption").textContent=(date?healthPlanLoggedDate(date)+" · ":"All saved dates · ")+all.length+" meals"+(all.length>visible.length?" · showing "+visible.length:"")+". Tap a meal to edit.";
 document.getElementById("healthMealHistoryMore").classList.toggle("hidden",all.length<=visible.length);
 if(typeof lifeHubRendered==="function")lifeHubRendered("healthMealHistoryScreen");
}
function healthMealHistoryOpen(id){
 if(storageGet(KEY_LOGIN)!=="true"||activeScreenId!=="healthMealHistoryScreen")return;
 const reviewed=healthMealHistoryReviews.get(id),current=healthDiaryLoad().entries.filter(e=>e.id===id);
 if(!reviewed||current.length!==1||JSON.stringify(current[0])!==reviewed){renderHealthMealHistory();return lifeToast("Meal changed. Review the updated history before editing.")}
 openHealthMealForm(id);
}
function renderHealthDiary(){
 const input=document.getElementById("healthDiaryDate");if(!input)return;
 if(lifeCanRefreshLocalCalendar())healthUpdateCalendarClock();
 if(input.dataset.lifeDateReady==="true"){input.dataset.lifeDateValue=healthDiaryDay;input.value=healthDiaryDay.split("-").reverse().join("/")}else input.value=healthDiaryDay;
 const diary=healthDiaryLoad(),items=diary.entries.filter(e=>e.date===healthDiaryDay),total=items.reduce((sum,e)=>sum+e.kcal,0);
 const kcal=n=>Math.round(n).toLocaleString("en-MY")+" kcal";
 document.getElementById("healthDiaryTotal").textContent=kcal(total);
 document.getElementById("healthDiaryTarget").textContent=diary.target?kcal(diary.target)+" daily target":"No daily target set";
 const bar=document.getElementById("healthDiaryProgress");bar.classList.toggle("hidden",!diary.target);
 document.getElementById("healthDiaryProgressFill").style.width=(diary.target?Math.min(100,total/diary.target*100):0)+"%";
 document.getElementById("healthDiaryRemaining").textContent=diary.target?(total<=diary.target?kcal(diary.target-total)+" remaining":kcal(total-diary.target)+" above your target"):"";
 const preview=healthMealPreview(diary.entries,healthDiaryDay);
 document.getElementById("healthDiaryList").innerHTML=preview.length?preview.map(e=>healthMealRowMarkup(e)).join(""):'<div class="calendar-empty">No meals recorded for this date.</div>';
 if(typeof activeScreenId!=="undefined"&&activeScreenId==="healthMealHistoryScreen")renderHealthMealHistory(diary);
 const watchRaw=watchDisplaySnapshot(),watchNow=new Date(),watchPast=watchPastDisplay(watchRaw,watchNow);
 renderHealthPlanning(diary,watchRaw,watchNow);
 renderWatchCard();
 renderStepTracker(watchPast);
 renderVitalTracker(watchPast);renderSleepTracker(watchPast);renderSportsTracker(watchPast);renderWatchReviewQueue(watchPast);renderWatchDaySummary(watchRaw,watchNow);renderWatchDetailDates(watchPast);
 healthRenderedPastView=watchPast;
 // Native results are refreshed with the diary, without changing healthTab.
 if(typeof watchViewNeedsRefresh==="function"&&watchViewNeedsRefresh("healthScreen")){
  renderWatchFunctions();watchViewRendered("healthScreen");
 }
 healthRenderedDay=healthDiaryDay;healthRenderedToday=lifeDateToday();
}
function openHealthMealForm(id=null,planId=null,presetId=null){
 const diary=healthDiaryLoad(),old=id?diary.entries.find(e=>e.id===id):null,plan=planId?diary.plans.find(e=>e.id===String(planId)):null;
 if((id&&!old)||(planId&&!plan)){lifeToast("This meal or plan is no longer available. Refresh and try again.");return}
 if(plan&&healthPlanIsLogged(plan,diary)){lifeToast("This planned meal is already logged. Open its existing log.");return}
 healthEditingId=old?.id||null;healthPlanSourceId=plan?.id||null;
 healthMealRevision=old?JSON.stringify(old):null;healthPlanSourceRevision=plan?JSON.stringify(plan):null;
 const draft=old||plan,linkedPlan=plan||(old&&diary.plans.find(p=>p.loggedEntryId===old.id));
 const dateNote=linkedPlan?"Calories count on the actual diary date. The planned meal remains on "+healthPlanLoggedDate(linkedPlan.date)+".":"";
 const meals=["Breakfast","Lunch","Dinner","Snack","Other"];
 const body='<form id="healthMealForm" onsubmit="saveHealthMeal(event)">'+healthFoodPortionMarkup("healthMeal",diary,draft,presetId)+'<div class="field"><label for="healthMealFood">Food / drink</label><input id="healthMealFood" required maxlength="120" placeholder="e.g. Lunch" value="'+lifeEscape(draft?.food||"")+'"></div><div class="debt-form-grid"><div class="field"><label for="healthMealType">Meal</label><select id="healthMealType">'+meals.map(m=>'<option '+(m===(draft?.meal||"Other")?"selected":"")+'>'+m+'</option>').join("")+'</select></div><div class="field"><label for="healthMealKcal">Calories (kcal)</label><input id="healthMealKcal" type="number" min="0" max="100000" step="1" required placeholder="0" value="'+lifeEscape(draft?.kcal??"")+'"></div><div class="field full-width"><label for="healthMealDate">Date</label><input id="healthMealDate" type="date" value="'+lifeEscape(draft?.date||healthDiaryDay)+'"></div></div>'+(dateNote?'<p class="small">'+lifeEscape(dateNote)+'</p>':'')+'<div class="cashflow-form-actions">'+(old?'<button type="button" class="danger" onclick="deleteHealthMeal()">Delete</button>':'')+'<button type="button" class="secondary" onclick="cfCloseModal()">Cancel</button><button type="submit" class="save-button">Save</button></div></form>';
 cfShowModal(old?"Edit meal":"Log meal",body);healthFoodBindPortion("healthMeal");
}
function saveHealthMeal(event){
 event.preventDefault();if(!event.currentTarget.reportValidity())return;
 const food=document.getElementById("healthMealFood").value.trim(),raw=document.getElementById("healthMealKcal").value,kcal=Number(raw),dateInput=document.getElementById("healthMealDate"),date=dateInput.dataset.lifeDateValue??dateInput.value;
 if(!food||raw===""||!Number.isInteger(kcal)||kcal<0||kcal>100000||!lifeValidDate(date)){lifeToast("Enter a food, valid date and calorie amount.");return}
 const selected=healthFoodReadPortion("healthMeal");if(!selected)return lifeToast("Review the saved food and quantity.");
 const entry={id:healthEditingId||("meal-"+Date.now()+"-"+Math.random().toString(36).slice(2,7)),food,meal:document.getElementById("healthMealType").value,kcal,date};
 healthFoodApplySnapshot(entry,selected.portion,selected.drink);if(!healthFoodPortionMatches(entry))return lifeToast("Review the calculated portion and calories.");
 const fields=healthPlanSourceId?["entries","plans"]:["entries"];if(selected.source)fields.push("foods");
 if(healthManualMutation(fields,diary=>{
  if(!healthFoodSourceUnchanged(selected.source,diary)){lifeToast("Saved food changed. Reopen this meal to review the latest calories.");return false}
  const plan=healthPlanSourceId?diary.plans.find(e=>e.id===healthPlanSourceId):null;
  if(healthPlanSourceId&&(!plan||healthPlanIsLogged(plan,diary))){lifeToast("This planned meal is already logged or no longer available.");return false}
  if(plan&&JSON.stringify(plan)!==healthPlanSourceRevision){lifeToast("The planned meal changed. Reopen it to review before logging.");return false}
  if(healthEditingId){const i=diary.entries.findIndex(e=>e.id===healthEditingId);if(i<0||JSON.stringify(diary.entries[i])!==healthMealRevision){lifeToast("The meal changed or was removed. Reopen it to review before saving.");return false}diary.entries[i]=healthFoodApplySnapshot({...diary.entries[i],...entry},selected.portion,selected.drink)}else diary.entries.push(entry);
  if(plan)plan.loggedEntryId=entry.id;
 })){healthEditingId=null;healthPlanSourceId=null;healthMealRevision=null;healthPlanSourceRevision=null;healthSetDiaryDay(date);cfCloseModal();renderHealthDiary();lifeToast("Meal saved.")}
}
async function deleteHealthMeal(){
 const id=healthEditingId,revision=healthMealRevision;if(!id||!await lifeConfirm("Delete this meal from your diary?","Delete meal?"))return;
 if(healthEditingId!==id||healthMealRevision!==revision)return;
 if(healthManualMutation(["entries","plans"],diary=>{const current=diary.entries.find(e=>e.id===id);if(!current||JSON.stringify(current)!==revision){lifeToast("The meal changed or was removed. Reopen it to review before deleting.");return false}diary.entries=diary.entries.filter(e=>e.id!==id);diary.plans.forEach(p=>{if(p.loggedEntryId===id)p.loggedEntryId=null})})){healthEditingId=null;healthMealRevision=null;healthPlanSourceId=null;healthPlanSourceRevision=null;cfCloseModal();renderHealthDiary();lifeToast("Meal deleted.")}
}
async function editHealthDiaryTarget(){
 const diary=healthDiaryLoad(),values=await lifeAskForm("Daily calorie target",[{label:"Your chosen daily target (kcal). Leave blank to clear.",type:"number",min:1,step:1,value:diary.target??""}]);
 if(!values)return;
 const value=values[0].trim(),target=Number(value);
 if(value!==""&&(!Number.isInteger(target)||target<=0||target>100000)){lifeToast("Enter a valid positive calorie target or leave blank.");return}
 if(healthManualMutation(["target"],draft=>{if(draft.target!==diary.target){lifeToast("The target changed. Open it again before saving.");return false}draft.target=value===""?null:target})){renderHealthDiary();lifeToast("Target updated.")}
}
async function exportHealthDiary(){
 const diary=healthDiaryLoad();
 const rows=[["Date","Meal","Food","Calories (kcal)","Volume per serving (ml)","Temperature","Sugar level"],...diary.entries.map(e=>[e.date,e.meal,e.food,e.kcal,e.drinkDetails?.volumeMl,HEALTH_DRINK_TEMPERATURES[e.drinkDetails?.temperature],HEALTH_DRINK_SUGARS[e.drinkDetails?.sugar]])];
 const csv=rows.map(row=>row.map(v=>{let s=String(v??"");if(typeof v!=="number"&&/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}).join(",")).join("\r\n");
 try{const mode=await lifeDownloadBlob(new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}),"life-exp-meals-"+lifeDateToday()+".csv");if(mode==="browser")lifeToast("Meal diary exported. Keep it private.")}catch(error){lifeToast("Could not export your meal diary.")}

}

/* HEALTH PLANNING */
let healthTab="overview",healthPlanEditingId=null,healthPlanEditingRevision=null,healthWorkoutEditingId=null,healthPlanSourceId=null;
const HEALTH_MEALS=["Breakfast","Lunch","Dinner","Snack","Other"];
const HEALTH_WORKOUT_TYPES=["Strength","Cardio","Mobility","Sport","Other"];
const HEALTH_LEVELS=["Any level","Beginner","Intermediate","Advanced"];
const HEALTH_EQUIPMENT=["None","Bodyweight","Dumbbells","Gym","Other"];
function healthPlanValid(e){
 return e&&typeof e.id==="string"&&lifeValidDate(e.date)&&typeof e.food==="string"&&e.food.trim()&&e.food.length<=120&&HEALTH_MEALS.includes(e.meal)&&(e.kcal===null||(Number.isInteger(e.kcal)&&e.kcal>=0&&e.kcal<=100000))&&(e.loggedEntryId==null||typeof e.loggedEntryId==="string")&&healthFoodPortionMatches(e);
}
function healthWorkoutValid(e){
 return e&&typeof e.id==="string"&&lifeValidDate(e.date)&&typeof e.title==="string"&&e.title.trim()&&e.title.length<=120&&HEALTH_WORKOUT_TYPES.includes(e.category)&&HEALTH_LEVELS.includes(e.difficulty)&&HEALTH_EQUIPMENT.includes(e.equipment)&&(e.minutes===null||(Number.isInteger(e.minutes)&&e.minutes>0&&e.minutes<=1440))&&typeof e.done==="boolean"&&(e.exercises===undefined||exerciseSelectedValid(e.exercises))&&(e.source===undefined||["manual","aolon","other"].includes(e.source))&&(e.distanceKm==null||(typeof e.distanceKm==="number"&&Number.isFinite(e.distanceKm)&&e.distanceKm>=0&&e.distanceKm<=1000))&&(e.steps==null||(Number.isInteger(e.steps)&&e.steps>=0&&e.steps<=200000))&&(e.burnedKcal==null||(Number.isInteger(e.burnedKcal)&&e.burnedKcal>=0&&e.burnedKcal<=100000))&&typeof e.notes==="string"&&e.notes.length<=1000;
}
function setHealthTab(tab){
 // Preserve older internal links while the old Progress tab is retired.
 if(tab==="progress")tab="nutrition";
 if(!["overview","nutrition","workouts","watch"].includes(tab))return;
 if(tab!=="overview"&&!lifeFeatureEnabled(tab))tab="overview";
 healthTab=tab;
 if(tab==="overview")renderWatchCard();
 if(tab==="watch"){renderWatchFunctions();renderPersistentWatch();renderVitalTracker();renderSleepTracker();renderSportsTracker();renderWatchReviewQueue();renderWatchDaySummary();}
 document.querySelectorAll("[data-health-tab]").forEach(b=>{const active=b.dataset.healthTab===tab;b.classList.toggle("active",active);b.setAttribute("aria-selected",String(active))});
 document.querySelectorAll("[data-health-panel]").forEach(p=>p.classList.toggle("hidden",p.dataset.healthPanel!==tab));
}
function openNutritionWaterDiary(){
 if(storageGet(KEY_LOGIN)!=="true"||!lifeFeatureEnabled("nutrition"))return;
 setHealthTab("nutrition");
 if(typeof activeScreenId!=="undefined"&&activeScreenId!=="healthScreen")showScreen("healthScreen");
 const title=document.getElementById("healthWaterDiaryTitle");
 if(title){title.focus({preventScroll:true});title.scrollIntoView({block:"start",behavior:"auto"})}
}
function healthWeekDays(date){
 const n=new Date(date+"T12:00:00Z").getUTCDay(),monday=plannerPlusDays(date,-((n+6)%7));
 return Array.from({length:7},(_,i)=>plannerPlusDays(monday,i));
}
function healthSelectDay(value){if(healthSetDiaryDay(value))renderHealthDiary()}
// The link prevents duplicate diary entries regardless of the actual date.
// Planning completion, however, belongs only to the plan's own date.
function healthPlanLinkedEntry(plan,diary){return plan.loggedEntryId?diary.entries.find(e=>e.id===plan.loggedEntryId)||null:null}
function healthPlanIsLogged(plan,diary){return !!healthPlanLinkedEntry(plan,diary)}
function healthPlanLogState(plan,diary){
 const entry=healthPlanLinkedEntry(plan,diary);
 return {entry,sameDay:!!entry&&entry.date===plan.date,otherDay:!!entry&&entry.date!==plan.date};
}
function healthPlanLoggedDate(date){return new Date(date+"T12:00:00Z").toLocaleDateString("en-MY",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"})}
function healthPlanLogNote(plan,diary){
 const state=healthPlanLogState(plan,diary);
 return state.otherDay?"Logged on "+healthPlanLoggedDate(state.entry.date)+" · not counted for this date.":state.sameDay?"Logged on planned date.":"";
}
function healthPlanPartition(plans,diary){
 const ordered=plans.slice().sort((a,b)=>HEALTH_MEALS.indexOf(a.meal)-HEALTH_MEALS.indexOf(b.meal));
 const active=[],logged=[];
 for(const plan of ordered)(healthPlanIsLogged(plan,diary)?logged:active).push(plan);
 return {active,logged};
}
let healthCompletedPlanDay="";
function healthDailySummary(diary,date){
 const entries=diary.entries.filter(e=>e.date===date),plans=diary.plans.filter(e=>e.date===date),workouts=diary.workouts.filter(e=>e.date===date),planStates=plans.map(p=>healthPlanLogState(p,diary));
 return {calories:entries.reduce((n,e)=>n+e.kcal,0),loggedMeals:entries.length,plans,plannedDone:planStates.filter(p=>p.sameDay).length,plannedOtherDay:planStates.filter(p=>p.otherDay).length,workouts,workoutDone:workouts.filter(w=>w.done).length,minutes:workouts.filter(w=>w.done).reduce((n,w)=>n+(w.minutes||0),0),burnedKcal:workouts.filter(w=>w.done&&w.burnedKcal!=null).reduce((n,w)=>n+w.burnedKcal,0),burnedCount:workouts.filter(w=>w.done&&w.burnedKcal!=null).length};
}
/* Saved watch sessions complement the manually logged planner, never add
 * to it. Distinguish reported zero from missing energy or duration. */
function healthWatchActivityDates(view,days,now=new Date()){
 const target=new Set(days.filter(d=>lifeValidDate(d)&&d<=view.today)),found=new Set(),window=watchRecentWindow(now);
 for(const field of ["steps","vitals","sleep","watchSports"]){
  if(!view.fields[field]?.readable)continue;
  for(const r of view.records[field]){
   const date=field==="watchSports"?r.start.slice(0,10):r.date;
   if(target.has(date)&&!found.has(date)&&watchRecordPast(field,r,window))found.add(date);
  }
 }
 return found;
}
function healthWatchWorkoutSummary(view,date,now=new Date()){
 const field=view.fields.watchSports,empty={count:null,energy:null,energyCount:0,seconds:null,durationCount:0,excludedFuture:0};
 if(!lifeValidDate(date)||date>view.today)return {...empty,status:"future"};
 if(!field?.readable)return {...empty,status:"unavailable",notice:field?watchDisplayNotice(field):"Saved history unavailable."};
 const window=watchRecentWindow(now),day=view.records.watchSports.filter(r=>r.start.slice(0,10)===date),rows=day.filter(r=>watchRecordPast("watchSports",r,window));
 const energy=rows.filter(r=>r.kcal!==null),duration=rows.filter(r=>r.durationSeconds!==null);
 return {status:rows.length?"recorded":"empty",count:rows.length,energy:energy.length?energy.reduce((n,r)=>n+r.kcal,0):null,energyCount:energy.length,seconds:duration.length?duration.reduce((n,r)=>n+r.durationSeconds,0):null,durationCount:duration.length,excludedFuture:day.length-rows.length,notice:watchDisplayNotice(field)};
}
function healthWatchWorkoutText(model){
 if(model.status==="future")return {value:"—",detail:"Watch history is only available for today or past dates."};
 if(model.status==="unavailable")return {value:"—",detail:model.notice||"Saved watch history unavailable."};
 const value=model.count?model.count+" saved "+(model.count===1?"session":"sessions"):"No saved sessions";
 const parts=model.count?[
  model.seconds===null?"Duration not reported":watchSportsDurationText(model.seconds)+" recorded duration · "+model.durationCount+"/"+model.count+" sessions",
  model.energy===null?"Energy not reported":model.energy.toLocaleString("en-MY")+" kcal watch-reported · "+model.energyCount+"/"+model.count+" sessions"
 ]:["No saved workout records for this date."];
 if(model.excludedFuture)parts.push("Future-time sessions excluded.");
 if(model.notice)parts.push(model.notice);
 return {value,detail:parts.join(" · ")};
}
function openHealthWatchWorkouts(){
 if(storageGet(KEY_LOGIN)!=="true"||activeScreenId!=="healthScreen"||!lifeFeatureEnabled("watch"))return;
 setHealthTab("watch");openWatchOverviewDetail("sports");
}
function renderHealthWatchWorkoutSummary(view,date,now){
 const text=healthWatchWorkoutText(healthWatchWorkoutSummary(view,date,now));
 for(const prefix of ["healthTodayWatchWorkout","healthPlannerWatchWorkout"]){
  watchSetText(document.getElementById(prefix+"Count"),text.value);
  watchSetText(document.getElementById(prefix+"Detail"),text.detail);
 }
}
function renderHealthPlanning(diary=healthDiaryLoad(),watchView=watchDisplaySnapshot(),now=new Date()){
 const host=document.getElementById("healthWeekStrip");if(!host)return;
 const summary=healthDailySummary(diary,healthDiaryDay),week=healthWeekDays(healthDiaryDay),watchDays=lifeFeatureEnabled("watch")?healthWatchActivityDates(watchView,week,now):new Set(),fmt=n=>Math.round(n).toLocaleString("en-MY");
 const nutritionVisible=lifeFeatureEnabled("nutrition"),workoutVisible=lifeFeatureEnabled("workouts");
 renderHealthWatchWorkoutSummary(watchView,healthDiaryDay,now);
 host.innerHTML=week.map(day=>{
  const d=new Date(day+"T12:00:00Z"),label=d.toLocaleDateString("en-MY",{weekday:"short",timeZone:"UTC"}),manualActivity=(nutritionVisible&&(diary.plans.some(e=>e.date===day)||diary.entries.some(e=>e.date===day)||diary.water.some(e=>e.date===day)||diary.weights.some(e=>e.date===day)))||(workoutVisible&&diary.workouts.some(e=>e.date===day)),watchActivity=watchDays.has(day),activity=manualActivity||watchActivity;
  return '<button type="button" class="health-week-day '+(day===healthDiaryDay?"active":"")+'" aria-pressed="'+(day===healthDiaryDay)+'" data-day="'+day+'" onclick="healthSelectDay(this.dataset.day)" aria-label="'+plannerDateText(day)+(manualActivity?" · planner or diary activity":"")+(watchActivity?" · saved watch activity":"")+'"><span>'+label+'</span><strong>'+d.getUTCDate()+'</strong><i class="'+(activity?"has-activity":"")+'"></i></button>';
 }).join("");
 document.getElementById("healthDateCaption").textContent=healthDiaryDay===lifeDateToday()?"Today":plannerDateText(healthDiaryDay);
 document.getElementById("healthTodayKcal").textContent=fmt(summary.calories)+" kcal";
 document.getElementById("healthTodayKcalNote").textContent=diary.target?"of "+fmt(diary.target)+" kcal chosen target":"No target set";
 const planCount=document.getElementById("healthTodayPlans");
 planCount.textContent=summary.plannedDone+" / "+summary.plans.length;
 if(planCount.previousElementSibling)planCount.previousElementSibling.textContent="Planned meals logged that day";
 if(planCount.nextElementSibling)planCount.nextElementSibling.textContent=summary.plannedOtherDay?summary.plannedOtherDay+" logged on another date · Meal planner ›":"Meal planner ›";
 document.getElementById("healthTodayWorkouts").textContent=summary.workoutDone+" / "+summary.workouts.length;
 document.getElementById("healthTodayEnergy").textContent=summary.burnedCount?fmt(summary.burnedKcal)+" kcal planner-reported":"Workout planner ›";
 const partition=healthPlanPartition(summary.plans,diary);
 const planRow=plan=>{
  const state=healthPlanLogState(plan,diary),note=healthPlanLogNote(plan,diary);
  return '<div class="health-plan-item"><div class="health-plan-copy"><span class="health-plan-label">'+lifeEscape(plan.meal)+'</span><strong>'+lifeEscape(plan.food)+'</strong><small>'+(plan.kcal===null?"Calories not estimated":fmt(plan.kcal)+" kcal planned")+ (plan.foodPortion?" · "+lifeEscape(healthFoodPortionLabel(plan.foodPortion)):"")+(plan.drinkDetails?" · "+lifeEscape(healthDrinkLabel(plan.drinkDetails)):"")+'</small>'+(note?'<small>'+lifeEscape(note)+'</small>':'')+'</div><div class="health-plan-actions"><button type="button" class="'+(state.entry?"secondary":"primary")+'" data-plan-id="'+lifeEscape(plan.id)+'" onclick="logHealthPlan(this.dataset.planId)">'+(state.otherDay?"Edit log":state.sameDay?"✓ Logged":"Log meal")+'</button><button type="button" class="secondary" data-plan-id="'+lifeEscape(plan.id)+'" onclick="openHealthPlanForm(this.dataset.planId)">Edit</button></div></div>';
 };
 document.getElementById("healthPlanList").innerHTML=partition.active.length?partition.active.map(planRow).join(""):'<div class="calendar-empty">'+(partition.logged.length?"All planned meals logged. Nothing left to log.":"No meals planned. Add your own breakfast, lunch, dinner or snacks.")+'</div>';
 const completed=document.getElementById("healthCompletedPlans"),count=document.getElementById("healthCompletedPlanCount"),list=document.getElementById("healthCompletedPlanList");
 if(completed&&count&&list){
  if(healthCompletedPlanDay!==healthDiaryDay){completed.open=false;healthCompletedPlanDay=healthDiaryDay}
  completed.classList.toggle("hidden",!partition.logged.length);if(!partition.logged.length)completed.open=false;
  count.textContent=String(partition.logged.length);list.innerHTML=partition.logged.map(planRow).join("");
 }
 document.getElementById("healthWorkoutSummary").textContent=summary.workoutDone+" of "+summary.workouts.length+" planner workouts completed"+(summary.minutes?" · "+summary.minutes+" min logged":"")+(summary.burnedCount?" · "+fmt(summary.burnedKcal)+" kcal planner-reported":"");
 renderHealthProgress(diary);
 document.getElementById("healthWorkoutList").innerHTML=summary.workouts.length?summary.workouts.map(w=>'<div class="health-plan-item"><div class="health-plan-copy"><span class="health-plan-label">'+lifeEscape(w.category)+" · "+lifeEscape(w.difficulty)+'</span><strong>'+lifeEscape(w.title)+'</strong><small>'+lifeEscape(w.equipment)+(w.minutes!==null?" · "+w.minutes+" min":"")+(w.burnedKcal!=null?(w.done?" · ":" · Not counted yet: ")+fmt(w.burnedKcal)+" kcal reported":"")+'</small>'+(w.source&&w.source!=="manual"?'<small>Manually logged from '+(w.source==="aolon"?"Aolon GT6 Pro":"wearable")+'</small>':"")+(w.distanceKm!=null||w.steps!=null?'<small>'+(w.distanceKm!=null?w.distanceKm.toLocaleString("en-MY")+" km":"")+(w.distanceKm!=null&&w.steps!=null?" · ":"")+(w.steps!=null?w.steps.toLocaleString("en-MY")+" steps":"")+'</small>':"")+(w.exercises?.length?'<ul class="workout-exercises-preview">'+w.exercises.map(e=>'<li>'+lifeEscape(exercisePreviewText(e))+'</li>').join("")+'</ul>':"")+(w.notes?'<p class="health-workout-notes">'+lifeEscape(w.notes)+'</p>':"")+'</div><div class="health-plan-actions"><button type="button" class="'+(w.done?"secondary":"primary")+'" data-workout-id="'+lifeEscape(w.id)+'" onclick="toggleHealthWorkout(this.dataset.workoutId)">'+(w.done?"✓ Done":"Complete")+'</button><button type="button" class="secondary" data-workout-id="'+lifeEscape(w.id)+'" onclick="openHealthWorkoutForm(this.dataset.workoutId)">Edit</button></div></div>').join(""):'<div class="calendar-empty">No workout planned for this date. Add your own session or activity.</div>';
}
/* HEALTH PROGRESS */
let healthWaterDraftDay="",healthWaterDraftAmount=HEALTH_DRINK_DEFAULT_ML,healthWaterDraftCapacity=500,healthWaterDraftValid=true,healthWaterLastLog=null;
function healthWaterAmountValid(ml){return Number.isInteger(ml)&&ml>=1&&ml<=5000}
function healthWaterCapacityFor(ml){return ml<=500?500:ml<=1000?1000:ml<=1500?1500:Math.min(5000,Math.ceil(ml/500)*500)}
function healthWaterDraftReset(){healthWaterDraftDay="";healthWaterDraftAmount=HEALTH_DRINK_DEFAULT_ML;healthWaterDraftCapacity=500;healthWaterDraftValid=true;healthWaterLastLog=null}
function healthWaterCanLog(){return healthWaterDraftDay===healthDiaryDay&&healthDiaryDay<=lifeDateToday()&&storageGet(KEY_LOGIN)==="true"&&healthWaterDraftValid&&healthWaterAmountValid(healthWaterDraftAmount)}
function healthWaterSyncDraft(forceInput=false){
 const root=document.getElementById("healthWaterInteractive");if(!root)return;
 const input=document.getElementById("healthWaterAmount"),slider=document.getElementById("healthWaterSlider"),fmt=n=>n.toLocaleString("en-MY"),pct=Math.round(100*healthWaterDraftAmount/healthWaterDraftCapacity),future=healthDiaryDay>lifeDateToday();
 if(forceInput||healthWaterDraftValid&&input.value!==String(healthWaterDraftAmount))input.value=String(healthWaterDraftAmount);
 slider.max=String(healthWaterDraftCapacity);slider.value=String(healthWaterDraftAmount);input.disabled=future;slider.disabled=future;
 document.getElementById("healthWaterCapacity").textContent=fmt(healthWaterDraftCapacity)+" ml";
 document.getElementById("healthWaterFill").style.height=pct+"%";document.getElementById("healthWaterBottlePercent").textContent=pct+"%";
 document.getElementById("healthWaterLogLabel").textContent="Log "+fmt(healthWaterDraftAmount)+" ml";document.getElementById("healthWaterLogButton").disabled=!healthWaterCanLog();
 root.querySelectorAll("[data-water-ml]").forEach(b=>{b.disabled=future;b.setAttribute("aria-pressed",String(healthWaterDraftValid&&Number(b.dataset.waterMl)===healthWaterDraftAmount))});
 root.querySelectorAll(".water-adjust button").forEach(b=>b.disabled=future);
 const status=document.getElementById("healthWaterStatus");if(future)status.textContent="Select today or a past date to log water.";else if(!healthWaterDraftValid)status.textContent="Enter a whole amount from 1 to 5,000 ml.";
}
function healthWaterSetAmount(ml,keepCapacity=false){
 if(healthDiaryDay>lifeDateToday()||!healthWaterAmountValid(ml))return false;
 healthWaterDraftAmount=ml;healthWaterDraftValid=true;
 if(!keepCapacity||ml>healthWaterDraftCapacity)healthWaterDraftCapacity=healthWaterCapacityFor(ml);
 healthWaterSyncDraft(true);const status=document.getElementById("healthWaterStatus");if(status)status.textContent="Only saved when you tap Log.";return true;
}
function healthWaterInput(value){
 const raw=String(value).trim();
 if(!/^\d{1,4}$/.test(raw)||!healthWaterSetAmount(Number(raw))){healthWaterDraftValid=false;healthWaterSyncDraft(false)}
}
function healthWaterAmountBlur(){if(!healthWaterDraftValid)healthWaterSyncDraft(false)}
function healthWaterAdjust(delta){healthWaterSetAmount(Math.max(1,Math.min(5000,healthWaterDraftAmount+delta)),true)}
function healthWaterRenderInteractive(diary){
 const root=document.getElementById("healthWaterInteractive");if(!root)return;
 if(healthWaterDraftDay!==healthDiaryDay){healthWaterDraftDay=healthDiaryDay;healthWaterDraftAmount=HEALTH_DRINK_DEFAULT_ML;healthWaterDraftCapacity=500;healthWaterDraftValid=true;healthWaterLastLog=null;document.getElementById("healthWaterStatus").textContent="Only saved when you tap Log.";healthWaterSyncDraft(true)}
 const bottle=document.getElementById("healthWaterBottle");
 if(!bottle.dataset.bound){
  bottle.dataset.bound="true";
  const drag=e=>{if(healthDiaryDay>lifeDateToday())return;const bounds=document.getElementById("healthWaterBottleBody").getBoundingClientRect();if(bounds.height<=0)return;healthWaterSetAmount(Math.max(1,Math.min(healthWaterDraftCapacity,Math.round((bounds.bottom-e.clientY)/bounds.height*healthWaterDraftCapacity))),true)};
  bottle.addEventListener("pointerdown",e=>{if(healthDiaryDay>lifeDateToday())return;try{bottle.setPointerCapture(e.pointerId)}catch(error){}drag(e)});
  bottle.addEventListener("pointermove",e=>{if(bottle.hasPointerCapture(e.pointerId))drag(e)});
 }
 const undo=document.getElementById("healthWaterUndo"),last=healthWaterLastLog;
 undo.classList.toggle("hidden",!last||last.date!==healthDiaryDay||!diary.water.some(x=>x.id===last.id&&JSON.stringify(x)===JSON.stringify(last)));
 document.getElementById("healthWaterHistoryTitle").textContent=healthDiaryDay===lifeDateToday()?"Today's log":"Water log";
 healthWaterSyncDraft();
}
function healthWaterLogDraft(){
 if(!healthWaterCanLog())return lifeToast("Review the water amount and selected date.");
 // Capture the draft day; a local date rollover cannot silently move a drink.
 const date=healthWaterDraftDay,amount=healthWaterDraftAmount;
 if(healthFollowToday&&date!==lifeDateToday()){healthUpdateCalendarClock();renderHealthDiary();return lifeToast("The date changed. Review before logging.")}
 if(addHealthWater(amount,date)){const status=document.getElementById("healthWaterStatus");if(status)status.textContent="Logged "+amount.toLocaleString("en-MY")+" ml. Undo is available in the water log."}
}
function healthWaterUndoLast(){
 const item=healthWaterLastLog;if(!item||item.date!==healthDiaryDay)return;
 if(healthManualMutation(["water"],d=>{const index=d.water.findIndex(x=>x.id===item.id);if(index<0||JSON.stringify(d.water[index])!==JSON.stringify(item)){lifeToast("The log changed. Review it before removing.");return false}d.water.splice(index,1)})){healthWaterLastLog=null;renderHealthDiary();lifeToast("Last water log undone.");const status=document.getElementById("healthWaterStatus");if(status)status.textContent="Last log undone."}
}
function healthWaterLogTime(e){
 if(!e.waterLoggedAt)return "";
 const d=new Date(e.waterLoggedAt);if(!Number.isFinite(d.getTime()))return "";
 const day=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");
 return day===e.date?" · Logged "+d.toLocaleTimeString("en-MY",{hour:"2-digit",minute:"2-digit",hour12:false}):"";
}
function healthWaterTargetValid(v){return Number.isInteger(v)&&v>0&&v<=20000}
function healthWaterValid(e){return !!e&&typeof e.id==="string"&&lifeValidDate(e.date)&&healthWaterAmountValid(e.ml)&&(e.waterLoggedAt===undefined||typeof e.waterLoggedAt==="string"&&e.waterLoggedAt.length===24&&Number.isFinite(Date.parse(e.waterLoggedAt))&&new Date(e.waterLoggedAt).toISOString()===e.waterLoggedAt)}
function healthWeightValid(e){return !!e&&typeof e.id==="string"&&lifeValidDate(e.date)&&typeof e.kg==="number"&&Number.isFinite(e.kg)&&e.kg>=1&&e.kg<=500&&Math.abs(e.kg*10-Math.round(e.kg*10))<0.0001}
function healthWaterSum(diary,date){return (diary.water||[]).filter(e=>e.date===date).reduce((sum,e)=>sum+e.ml,0)}
function healthWeightPeriod(diary,date){return (diary.weights||[]).filter(e=>e.date<=date&&e.date>=plannerPlusDays(date,-29)).sort((a,b)=>a.date.localeCompare(b.date))}
function healthWeightDelta(a,b){return (Math.round(b.kg*10)-Math.round(a.kg*10))/10}
function renderHealthProgress(diary){
 const total=healthWaterSum(diary,healthDiaryDay),target=diary.waterTarget,fmt=n=>n.toLocaleString("en-MY");
 document.getElementById("healthTodayWater").textContent=fmt(total)+" ml";
 document.getElementById("healthTodayWaterNote").textContent=target?"of "+fmt(target)+" ml chosen target":"Water diary ›";
 document.getElementById("healthWaterTotal").textContent=fmt(total)+" ml";
 document.getElementById("healthWaterTargetNote").textContent=target?(total>=target?"Personal target reached":fmt(target-total)+" ml remaining")+" · target "+fmt(target)+" ml":"No personal target set";
 const pct=target?Math.round(total/target*100):0;document.getElementById("healthWaterPercent").textContent=target?pct+"%":"";document.getElementById("healthWaterProgress").setAttribute("aria-valuenow",String(Math.min(100,pct)));
 document.getElementById("healthWaterProgress").classList.toggle("hidden",!target);
 document.getElementById("healthWaterProgressFill").style.width=(target?Math.min(100,100*total/target):0)+"%";
 const water=diary.water.filter(e=>e.date===healthDiaryDay);
 document.getElementById("healthWaterList").innerHTML=water.length?water.slice().reverse().map(e=>'<div class="health-plan-item water-history-row"><div class="water-history-icon" aria-hidden="true"><svg viewBox="0 0 20 20"><path d="M10 2C7 6 4 9 4 12a6 6 0 1012 0c0-3-3-6-6-10Z"/></svg></div><div class="health-plan-copy"><strong>'+fmt(e.ml)+' ml</strong><small>Mineral water'+lifeEscape(healthWaterLogTime(e))+'</small></div><button type="button" class="secondary" data-progress-id="'+lifeEscape(e.id)+'" onclick="openHealthWaterForm(this.dataset.progressId)">Edit</button></div>').join(""):cfEmpty("No water logged for this date.");
 healthWaterRenderInteractive(diary);
 const weights=healthWeightPeriod(diary,healthDiaryDay);
 if(!weights.length){document.getElementById("healthWeightChart").innerHTML=cfEmpty("Log your actual weight to see progress.");document.getElementById("healthWeightList").innerHTML="";return}
 const last=weights.at(-1),first=weights[0],delta=healthWeightDelta(first,last),low=Math.min(...weights.map(w=>w.kg)),high=Math.max(...weights.map(w=>w.kg)),range=Math.max(1,high-low),mid=(low+high)/2,baseDate=plannerPlusDays(healthDiaryDay,-29);
 const points=weights.map(w=>{const days=(Date.parse(w.date+"T12:00:00Z")-Date.parse(baseDate+"T12:00:00Z"))/86400000;return [12+296*days/29,54-(w.kg-mid)*84/range]});
 const path=points.map((p,i)=>(i?"L":"M")+p[0].toFixed(1)+" "+p[1].toFixed(1)).join(" ");
 const chart='<svg viewBox="0 0 320 108" role="img" aria-label="Weight measurements in the selected 30-day period"><path d="M12 12H308 M12 54H308 M12 96H308" stroke="var(--border)" stroke-width="1" fill="none"/><path d="'+path+'" stroke="currentColor" fill="none" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>'+points.map(p=>'<circle cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="3" fill="currentColor"/>').join("")+'</svg>';
 document.getElementById("healthWeightChart").innerHTML='<div class="weight-chart"><div class="weight-chart-stat"><div><span class="small">Latest logged</span><br><strong>'+last.kg.toFixed(1)+' kg</strong></div><span class="small">'+(weights.length>1?(delta>0?"+":"")+delta.toFixed(1)+" kg since "+plannerDateText(first.date):plannerDateText(last.date))+'</span></div>'+chart+'<div class="weight-labels"><span>'+plannerDateText(baseDate)+'</span><span>'+plannerDateText(healthDiaryDay)+'</span></div></div>';
 document.getElementById("healthWeightList").innerHTML=weights.slice().reverse().map(w=>'<div class="health-plan-item"><div class="health-plan-copy"><strong>'+w.kg.toFixed(1)+' kg</strong><small>'+plannerDateText(w.date)+'</small></div><button type="button" class="secondary" data-progress-id="'+lifeEscape(w.id)+'" onclick="openHealthWeightForm(this.dataset.progressId)">Edit</button></div>').join("");
}
function addHealthWater(ml,date=healthDiaryDay){
 const item={id:"water-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),date,ml,waterLoggedAt:new Date().toISOString()};
 if(!healthWaterValid(item)||item.date>lifeDateToday()||date!==healthDiaryDay){lifeToast("Select today or a past day and a valid amount.");return false}
 if(healthManualMutation(["water"],diary=>{diary.water.push(item)})){healthWaterLastLog={...item};renderHealthDiary();lifeToast("Water logged.");return true}
 return false;
}
async function editHealthWaterTarget(){
 const diary=healthDiaryLoad(),values=await lifeAskForm("Personal water target",[{label:"Daily target (ml), blank to remove",type:"number",value:diary.waterTarget??"",placeholder:"Optional",step:"1",min:"1"}],"Save");if(!values)return;
 const value=values[0].trim()===""?null:Number(values[0]);if(value!==null&&!healthWaterTargetValid(value))return lifeToast("Enter a positive whole amount in ml, or leave it blank.");
 if(healthManualMutation(["waterTarget"],draft=>{if(draft.waterTarget!==diary.waterTarget){lifeToast("The target changed. Open it again before saving.");return false}draft.waterTarget=value}))renderHealthDiary();
}
function healthProgressEditDialog(kind,item){
 const isWater=kind==="water",field=isWater?"ml":"kg";
 lifeOpenDialog(isWater?"Edit water log":"Edit weight log",'<form id="healthProgressEdit"><div class="field"><label>Amount ('+field+')</label><input id="healthProgressValue" type="number" required min="1" max="'+(isWater?5000:500)+'" step="'+(isWater?1:.1)+'" value="'+item[field]+'"></div><div class="cashflow-form-actions"><button type="button" class="secondary" onclick="lifeCloseDialog(null)">Cancel</button><button type="submit" class="save-button">Save</button><button type="button" class="danger" id="healthProgressDelete">Delete</button></div></form>');
 const key=isWater?"water":"weights",valid=isWater?healthWaterValid:healthWeightValid;
 document.getElementById("healthProgressEdit").addEventListener("submit",event=>{event.preventDefault();const amount=Number(document.getElementById("healthProgressValue").value);if(healthManualMutation([key],a=>{const i=a[key].findIndex(x=>x.id===item.id);if(i<0||JSON.stringify(a[key][i])!==JSON.stringify(item)){lifeToast("The reading changed. Open it again.");return false}const changed={...a[key][i],[field]:amount};if(!valid(changed)){lifeToast("Enter a valid measurement.");return false}a[key][i]=changed})){lifeCloseDialog(null);renderHealthDiary();if(!isWater)loadHealthMeasurements();lifeToast("Log updated.")}});
 document.getElementById("healthProgressDelete").addEventListener("click",async()=>{if(!await lifeConfirm("Delete this measurement?","Delete log?"))return;if(healthManualMutation([key],a=>{const current=a[key].find(x=>x.id===item.id);if(!current||JSON.stringify(current)!==JSON.stringify(item)){lifeToast("The reading changed. Open it again.");return false}a[key]=a[key].filter(x=>x.id!==item.id)})){lifeCloseDialog(null);renderHealthDiary();if(!isWater)loadHealthMeasurements();lifeToast("Log deleted.")}});
}
async function openHealthWaterForm(id=null){
 if(id){const found=healthDiaryLoad().water.find(e=>e.id===id);if(found)healthProgressEditDialog("water",found);return}
 const date=healthDiaryDay,values=await lifeAskForm("Log water",[{label:"Water amount (ml)",type:"number",min:"1",step:"1",required:true,value:HEALTH_DRINK_DEFAULT_ML}],"Save");if(values)addHealthWater(Number(values[0]),date);
}
async function openHealthWeightForm(id=null){
 const diary=healthDiaryLoad(),old=id?diary.weights.find(e=>e.id===id):diary.weights.find(e=>e.date===healthDiaryDay);
 if(old){healthProgressEditDialog("weight",old);return}
 if(healthDiaryDay>lifeDateToday())return lifeToast("Choose today or a past day to log a measurement.");
 const date=healthDiaryDay,values=await lifeAskForm("Log actual weight",[{label:"Weight (kg)",type:"number",min:"1",step:"0.1",required:true}],"Save");if(!values)return;
 const item={id:"weight-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),date,kg:Number(values[0])};if(!healthWeightValid(item))return lifeToast("Enter a valid weight in kg, to one decimal place.");
 if(healthManualMutation(["weights"],latest=>{if(latest.weights.some(w=>w.date===date)){lifeToast("A weight was already logged on this date. Edit that measurement instead.");return false}latest.weights.push(item)})){renderHealthDiary();loadHealthMeasurements();lifeToast("Weight logged. Profile uses the latest dated measurement.")}
}
function healthDateInputValue(id){const el=document.getElementById(id);return el.dataset.lifeDateValue??el.value}
function healthOptions(options,selected){return options.map(v=>'<option '+(v===selected?"selected":"")+'>'+lifeEscape(v)+'</option>').join("")}
function openHealthPlanForm(id=null,presetId=null){
 const diary=healthDiaryLoad(),old=id?diary.plans.find(e=>e.id===String(id)):null;
 if(id&&!old){lifeToast("This planned meal is no longer available.");return}
 healthPlanEditingId=old?.id||null;healthPlanEditingRevision=old?JSON.stringify(old):null;
 const linked=old?healthPlanLinkedEntry(old,diary):null;
 const body='<form id="healthPlanForm" onsubmit="saveHealthPlan(event)">'+healthFoodPortionMarkup("healthPlan",diary,old,presetId)+'<div class="field"><label for="healthPlanFood">Planned meal / drink</label><input id="healthPlanFood" required maxlength="120" value="'+lifeEscape(old?.food||"")+'" placeholder="e.g. Breakfast"></div><div class="debt-form-grid"><div class="field"><label for="healthPlanType">Meal</label><select id="healthPlanType">'+healthOptions(HEALTH_MEALS,old?.meal||"Breakfast")+'</select></div><div class="field"><label for="healthPlanKcal">Estimated calories (optional)</label><input id="healthPlanKcal" type="number" min="0" max="100000" step="1" value="'+lifeEscape(old?.kcal??"")+'" placeholder="Unknown"></div><div class="field full-width"><label for="healthPlanDate">Planned date</label><input id="healthPlanDate" type="date" value="'+lifeEscape(old?.date||healthDiaryDay)+'"></div></div><p class="small">A planned meal is not counted in your calorie diary until you log it.</p>'+(linked?'<p class="small">'+lifeEscape("The linked diary entry is logged on "+healthPlanLoggedDate(linked.date)+". Changing the plan date does not move that entry.")+'</p>':'')+'<div class="cashflow-form-actions">'+(old?'<button type="button" class="danger" onclick="deleteHealthPlan()">Delete</button>':'')+'<button type="button" class="secondary" onclick="cfCloseModal()">Cancel</button><button type="submit" class="save-button">Save</button></div></form>';
 cfShowModal(old?"Edit planned meal":"Plan a meal",body);healthFoodBindPortion("healthPlan");
}
function saveHealthPlan(event){
 event.preventDefault();if(!event.currentTarget.reportValidity())return;
 const raw=document.getElementById("healthPlanKcal").value,selected=healthFoodReadPortion("healthPlan");if(!selected)return lifeToast("Review the saved food and quantity.");let plan;
 if(healthManualMutation(selected.source?["plans","foods"]:["plans"],diary=>{
 if(!healthFoodSourceUnchanged(selected.source,diary)){lifeToast("Saved food changed. Reopen the plan before saving.");return false}
 const old=diary.plans.find(e=>e.id===healthPlanEditingId);
 if(healthPlanEditingId&&(!old||JSON.stringify(old)!==healthPlanEditingRevision)){lifeToast("This plan changed or was removed. Reopen it before saving.");return false}
 plan={...old,id:old?.id||("meal-plan-"+Date.now()+"-"+Math.random().toString(36).slice(2,7)),food:document.getElementById("healthPlanFood").value.trim(),meal:document.getElementById("healthPlanType").value,date:healthDateInputValue("healthPlanDate"),kcal:raw===""?null:Number(raw),loggedEntryId:old?.loggedEntryId||null};
 healthFoodApplySnapshot(plan,selected.portion,selected.drink);
 if(!healthPlanValid(plan)){lifeToast("Check the meal name, date and optional calorie amount.");return false}
 if(old)diary.plans[diary.plans.findIndex(e=>e.id===old.id)]=plan;else diary.plans.push(plan);
 })){healthSetDiaryDay(plan.date);cfCloseModal();renderHealthDiary();lifeToast("Meal plan saved.")}
}
async function deleteHealthPlan(){
 const id=healthPlanEditingId,revision=healthPlanEditingRevision;if(!id||!await lifeConfirm("Delete this planned meal? Any logged diary entry will remain.","Delete planned meal?"))return;
 if(healthPlanEditingId!==id||healthPlanEditingRevision!==revision)return;
 if(healthManualMutation(["plans"],diary=>{const current=diary.plans.find(e=>e.id===id);if(!current||JSON.stringify(current)!==revision){lifeToast("The plan changed. Reopen it before deleting.");return false}diary.plans=diary.plans.filter(e=>e.id!==id)})){cfCloseModal();renderHealthDiary();lifeToast("Meal plan deleted.")}
}
function logHealthPlan(id){
 const diary=healthDiaryLoad(),plan=diary.plans.find(e=>e.id===String(id));if(!plan)return;
 if(healthPlanIsLogged(plan,diary))openHealthMealForm(plan.loggedEntryId);
 else openHealthMealForm(null,plan.id);
}
function openHealthWorkoutForm(id=null,presetExerciseId=null){
 const old=id?healthDiaryLoad().workouts.find(e=>e.id===String(id)):null;healthWorkoutEditingId=old?.id||null;exerciseBeginDraft(old,presetExerciseId);const preset=LIFE_EXERCISES.find(x=>x.id===presetExerciseId);
 const body='<form id="healthWorkoutForm" onsubmit="saveHealthWorkout(event)"><div class="field"><label for="healthWorkoutTitle">Workout / activity</label><input id="healthWorkoutTitle" required maxlength="120" value="'+lifeEscape(old?.title||preset?.name||"")+'" placeholder="e.g. Walking or strength session"></div><div class="debt-form-grid"><div class="field"><label for="healthWorkoutType">Type</label><select id="healthWorkoutType">'+healthOptions(HEALTH_WORKOUT_TYPES,old?.category||preset?.category||"Cardio")+'</select></div><div class="field"><label for="healthWorkoutDifficulty">Difficulty</label><select id="healthWorkoutDifficulty">'+healthOptions(HEALTH_LEVELS,old?.difficulty||"Any level")+'</select></div><div class="field"><label for="healthWorkoutEquipment">Equipment</label><select id="healthWorkoutEquipment">'+healthOptions(HEALTH_EQUIPMENT,old?.equipment||"None")+'</select></div><div class="field"><label for="healthWorkoutMinutes">Minutes (optional)</label><input id="healthWorkoutMinutes" type="number" min="1" max="1440" step="1" value="'+lifeEscape(old?.minutes??"")+'" placeholder="Unknown"></div><div class="field full-width"><label for="healthWorkoutEnergy">Workout energy burned (optional kcal)</label><input id="healthWorkoutEnergy" type="number" min="0" max="100000" step="1" value="'+lifeEscape(old?.burnedKcal??"")+'" placeholder="Enter your measured or estimated value"><small class="small">Counted only when completed; never deducted from food calories.</small></div><div class="field full-width"><label for="healthWorkoutSource">Activity data source</label><select id="healthWorkoutSource"><option value="manual" '+((old?.source||"manual")==="manual"?"selected":"")+'>Manual entry</option><option value="aolon" '+(old?.source==="aolon"?"selected":"")+'>Aolon GT6 Pro (manual)</option><option value="other" '+(old?.source==="other"?"selected":"")+'>Other wearable (manual)</option></select></div><div class="field"><label for="healthWorkoutDistance">Distance (km, optional)</label><input id="healthWorkoutDistance" type="number" min="0" max="1000" step="0.01" value="'+lifeEscape(old?.distanceKm??"")+'" placeholder="Unknown"></div><div class="field"><label for="healthWorkoutSteps">Steps (optional)</label><input id="healthWorkoutSteps" type="number" min="0" max="200000" step="1" value="'+lifeEscape(old?.steps??"")+'" placeholder="Unknown"></div><div class="field full-width"><label for="healthWorkoutDate">Planned date</label><input id="healthWorkoutDate" type="date" value="'+lifeEscape(old?.date||healthDiaryDay)+'"></div></div>'+exerciseFormMarkup()+'<div class="field"><label for="healthWorkoutNotes">Exercise notes</label><textarea id="healthWorkoutNotes" maxlength="1000" rows="3" placeholder="Your chosen exercises, sets, repetitions or pace">'+lifeEscape(old?.notes||"")+'</textarea></div><div class="cashflow-form-actions">'+(old?'<button type="button" class="danger" onclick="deleteHealthWorkout()">Delete</button>':'')+'<button type="button" class="secondary" onclick="cfCloseModal()">Cancel</button><button type="submit" class="save-button">Save</button></div></form>';
 cfShowModal(old?"Edit workout":"Plan a workout",body);exerciseRenderDraft();
}
function saveHealthWorkout(event){
 event.preventDefault();if(!event.currentTarget.reportValidity())return;
 const raw=document.getElementById("healthWorkoutMinutes").value,energy=document.getElementById("healthWorkoutEnergy").value,distance=document.getElementById("healthWorkoutDistance").value,steps=document.getElementById("healthWorkoutSteps").value;
 let workout;
 if(healthManualMutation(["workouts"],diary=>{
 const old=diary.workouts.find(e=>e.id===healthWorkoutEditingId);
 if(healthWorkoutEditingId&&!old){lifeToast("This workout is no longer available.");return false}
 workout={...old,id:old?.id||("workout-"+Date.now()+"-"+Math.random().toString(36).slice(2,7)),title:document.getElementById("healthWorkoutTitle").value.trim(),category:document.getElementById("healthWorkoutType").value,difficulty:document.getElementById("healthWorkoutDifficulty").value,equipment:document.getElementById("healthWorkoutEquipment").value,minutes:raw===""?null:Number(raw),burnedKcal:energy===""?null:Number(energy),source:document.getElementById("healthWorkoutSource").value,distanceKm:distance===""?null:Number(distance),steps:steps===""?null:Number(steps),exercises:exerciseWorkoutSnapshot(),date:healthDateInputValue("healthWorkoutDate"),notes:document.getElementById("healthWorkoutNotes").value.trim(),done:old?.done||false};
 if(!healthWorkoutValid(workout)){lifeToast("Check the activity name, date, exercise values and optional reported metrics.");return false}
 if(old)diary.workouts[diary.workouts.findIndex(e=>e.id===old.id)]=workout;else diary.workouts.push(workout);
 })){healthSetDiaryDay(workout.date);cfCloseModal();renderHealthDiary();lifeToast("Workout plan saved.")}
}
function toggleHealthWorkout(id){
 let done;
 if(healthManualMutation(["workouts"],diary=>{const w=diary.workouts.find(e=>e.id===String(id));if(!w)return false;done=w.done=!w.done})){renderHealthDiary();lifeToast(done?"Workout completed.":"Marked as planned.")}
}
async function deleteHealthWorkout(){
 const id=healthWorkoutEditingId;if(!id||!await lifeConfirm("Delete this workout from your plan and history?","Delete workout?"))return;
 if(healthManualMutation(["workouts"],diary=>{if(!diary.workouts.some(e=>e.id===id))return false;diary.workouts=diary.workouts.filter(e=>e.id!==id)})){cfCloseModal();renderHealthDiary();lifeToast("Workout deleted.")}
}

