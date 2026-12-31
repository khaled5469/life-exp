/* Built-in LIFE EXP exercise catalogue. Original labels and metadata, no prescribed dose. */
const LIFE_EXERCISES=[
 ["walk","Walking","Cardio","None","Whole body"],["brisk-walk","Brisk walking","Cardio","None","Whole body"],["jog","Jogging","Cardio","None","Whole body"],["run","Running","Cardio","None","Whole body"],["cycling","Cycling","Cardio","Bicycle","Legs"],["stationary-bike","Stationary cycling","Cardio","Gym","Legs"],["treadmill","Treadmill walking","Cardio","Gym","Legs"],["elliptical","Elliptical","Cardio","Gym","Whole body"],["rowing-machine","Rowing machine","Cardio","Gym","Whole body"],["jump-rope","Jump rope","Cardio","Jump rope","Whole body"],["stair-climb","Stair climbing","Cardio","None","Legs"],
 ["squat","Bodyweight squat","Strength","Bodyweight","Legs"],["chair-squat","Chair squat","Strength","Chair","Legs"],["lunge","Reverse lunge","Strength","Bodyweight","Legs"],["step-up","Step-up","Strength","Step","Legs"],["calf-raise","Calf raise","Strength","Bodyweight","Calves"],["bridge","Glute bridge","Strength","Bodyweight","Glutes"],["wall-push-up","Wall push-up","Strength","Bodyweight","Chest / arms"],["push-up","Push-up","Strength","Bodyweight","Chest / arms"],["plank","Plank","Strength","Bodyweight","Core"],["side-plank","Side plank","Strength","Bodyweight","Core"],["bird-dog","Bird dog","Strength","Bodyweight","Core"],["dead-bug","Dead bug","Strength","Bodyweight","Core"],
 ["goblet-squat","Dumbbell goblet squat","Strength","Dumbbells","Legs"],["db-rdl","Dumbbell Romanian deadlift","Strength","Dumbbells","Posterior chain"],["db-row","Dumbbell row","Strength","Dumbbells","Back"],["db-chest","Dumbbell chest press","Strength","Dumbbells","Chest"],["db-shoulder","Dumbbell shoulder press","Strength","Dumbbells","Shoulders"],["db-curl","Dumbbell biceps curl","Strength","Dumbbells","Arms"],["db-triceps","Dumbbell triceps extension","Strength","Dumbbells","Arms"],["db-lateral","Dumbbell lateral raise","Strength","Dumbbells","Shoulders"],["db-carry","Farmer carry","Strength","Dumbbells","Grip / core"],["band-row","Resistance band row","Strength","Resistance band","Back"],["band-pull","Band pull-apart","Strength","Resistance band","Shoulders"],["band-squat","Resistance band squat","Strength","Resistance band","Legs"],
 ["leg-press","Leg press","Strength","Gym","Legs"],["leg-curl","Leg curl","Strength","Gym","Hamstrings"],["lat-pulldown","Lat pulldown","Strength","Gym","Back"],["seated-row","Seated cable row","Strength","Gym","Back"],["chest-machine","Machine chest press","Strength","Gym","Chest"],["cable-triceps","Cable triceps pushdown","Strength","Gym","Arms"],["barbell-squat","Barbell squat","Strength","Barbell","Legs"],["bench-press","Barbell bench press","Strength","Barbell","Chest"],["deadlift","Barbell deadlift","Strength","Barbell","Posterior chain"],
 ["shoulder-roll","Shoulder rolls","Mobility","None","Shoulders"],["ankle-circle","Ankle circles","Mobility","None","Ankles"],["hip-circle","Hip circles","Mobility","None","Hips"],["cat-cow","Cat-cow","Mobility","Bodyweight","Spine"],["chest-stretch","Chest stretch","Mobility","None","Chest"],["hamstring-stretch","Hamstring stretch","Mobility","None","Legs"],["calf-stretch","Calf stretch","Mobility","None","Calves"],["hip-flexor","Hip flexor stretch","Mobility","None","Hips"],["thoracic-rotation","Thoracic rotation","Mobility","Bodyweight","Upper back"],
 ["badminton","Badminton","Sport","Racket","Whole body"],["football","Football","Sport","Ball","Whole body"],["basketball","Basketball","Sport","Ball","Whole body"],["swimming","Swimming","Sport","Pool","Whole body"]
].map(([id,name,category,equipment,area])=>Object.freeze({id,name,category,equipment,area}));
let workoutExerciseDraft=[],exercisePickerMode="browse";
function exerciseRecordValid(e){
 const bound=(v,max)=>v==null||(Number.isInteger(v)&&v>0&&v<=max);
 return !!e&&typeof e.id==="string"&&e.id.length<=100&&typeof e.name==="string"&&!!e.name.trim()&&e.name.length<=120&&(e.libraryId==null||(typeof e.libraryId==="string"&&e.libraryId.length<=80))&&bound(e.sets,100)&&bound(e.reps,1000)&&bound(e.minutes,1440);
}
function exerciseSelectedValid(list){return Array.isArray(list)&&list.length<=40&&list.every(exerciseRecordValid)&&new Set(list.map(e=>e.id)).size===list.length}
function exerciseSearch(query="",category="all",equipment="all"){
 const q=String(query).trim().toLowerCase();return LIFE_EXERCISES.filter(e=>(category==="all"||e.category===category)&&(equipment==="all"||e.equipment===equipment)&&(!q||[e.name,e.category,e.equipment,e.area].join(" ").toLowerCase().includes(q)));
}
function exerciseMake(name,libraryId=null){
 return {id:"exercise-"+Date.now()+"-"+Math.random().toString(36).slice(2,9),name,libraryId,sets:null,reps:null,minutes:null};
}
function exerciseBeginDraft(old,presetId=null){
 workoutExerciseDraft=old?.exercises?old.exercises.map(e=>({...e})):[];
 const p=LIFE_EXERCISES.find(x=>x.id===presetId);if(p)workoutExerciseDraft.push(exerciseMake(p.name,p.id));
}
function exerciseFormMarkup(){
 return '<div class="exercise-builder"><div class="section-heading"><strong>Exercises</strong><button type="button" class="secondary" onclick="exerciseOpenLibrary(\'workout\')">＋ Add exercise</button></div><p class="small">Choose from the library or add your own. Sets, reps and duration are optional and chosen by you.</p><div id="exerciseDraftList" class="cashflow-list"></div></div>';
}
function exerciseRenderDraft(){
 const host=document.getElementById("exerciseDraftList");if(!host)return;
 const field=(e,field,label,max)=>'<label class="exercise-field"><span>'+label+'</span><input type="number" min="1" max="'+max+'" step="1" placeholder="—" value="'+(e[field]??"")+'" data-id="'+lifeEscape(e.id)+'" data-field="'+field+'" oninput="exerciseUpdateDraft(this)" aria-label="'+label+' for '+lifeEscape(e.name)+'"></label>';
 host.innerHTML=workoutExerciseDraft.length?workoutExerciseDraft.map(e=>'<div class="exercise-draft-row"><div class="section-heading"><strong>'+lifeEscape(e.name)+'</strong><button type="button" class="secondary" data-id="'+lifeEscape(e.id)+'" onclick="exerciseRemoveDraft(this.dataset.id)" aria-label="Remove '+lifeEscape(e.name)+'">×</button></div><div class="exercise-fields">'+field(e,"sets","Sets",100)+field(e,"reps","Reps",1000)+field(e,"minutes","Minutes",1440)+'</div></div>').join(""):cfEmpty("No exercises added yet. You can still save a custom workout.");
}
function exerciseUpdateDraft(input){
 const e=workoutExerciseDraft.find(x=>x.id===input.dataset.id);if(!e||!["sets","reps","minutes"].includes(input.dataset.field))return;
 e[input.dataset.field]=input.value===""?null:Number(input.value);
}
function exerciseRemoveDraft(id){workoutExerciseDraft=workoutExerciseDraft.filter(e=>e.id!==id);exerciseRenderDraft()}
function exerciseOpenLibrary(mode="browse"){
 exercisePickerMode=mode;
 const options=values=>values.map(x=>'<option value="'+lifeEscape(x)+'">'+lifeEscape(x)+'</option>').join("");
 const cats=[...new Set(LIFE_EXERCISES.map(e=>e.category))],equip=[...new Set(LIFE_EXERCISES.map(e=>e.equipment))].sort();
 lifeOpenDialog("Exercise library",'<p class="small">Browse '+LIFE_EXERCISES.length+' built-in exercises. Choose activities suitable for you; no routine or intensity is prescribed.</p><input id="exerciseSearch" aria-label="Search exercises" placeholder="Search exercises, equipment, muscle area" oninput="exerciseRenderLibrary()"><div class="exercise-filters"><select id="exerciseCategory" onchange="exerciseRenderLibrary()" aria-label="Exercise category"><option value="all">All categories</option>'+options(cats)+'</select><select id="exerciseEquipment" onchange="exerciseRenderLibrary()" aria-label="Exercise equipment"><option value="all">All equipment</option>'+options(equip)+'</select></div><p id="exerciseLibraryCount" class="small"></p><div id="exerciseLibraryList" class="cashflow-list exercise-library-list"></div>'+(mode==="workout"?'<button type="button" class="secondary full" style="margin-top:12px" onclick="exerciseAddCustom()">＋ Custom exercise</button>':""));
 exerciseRenderLibrary();
}
function exerciseRenderLibrary(){
 const host=document.getElementById("exerciseLibraryList");if(!host)return;
 const items=exerciseSearch(document.getElementById("exerciseSearch").value,document.getElementById("exerciseCategory").value,document.getElementById("exerciseEquipment").value);
 document.getElementById("exerciseLibraryCount").textContent=items.length+" exercises";
 host.innerHTML=items.length?items.map(e=>'<button type="button" class="exercise-library-row" data-exercise-id="'+lifeEscape(e.id)+'" onclick="exerciseChoose(this.dataset.exerciseId)"><span><strong>'+lifeEscape(e.name)+'</strong><small>'+lifeEscape(e.category)+' · '+lifeEscape(e.equipment)+' · '+lifeEscape(e.area)+'</small></span><span class="exercise-add">'+(exercisePickerMode==="workout"?"＋":"Plan ›")+'</span></button>').join(""):cfEmpty("No matching exercises.");
}
function exerciseChoose(id){
 const e=LIFE_EXERCISES.find(x=>x.id===id);if(!e)return;
 const mode=exercisePickerMode;lifeCloseDialog(null);
 if(mode==="browse"){openHealthWorkoutForm(null,e.id);return}
 if(workoutExerciseDraft.length>=40)return lifeToast("A workout can contain up to 40 exercises.");
 workoutExerciseDraft.push(exerciseMake(e.name,e.id));exerciseRenderDraft();
}
async function exerciseAddCustom(){
 const values=await lifeAskForm("Custom exercise",[{label:"Exercise name",required:true}],"Add exercise");
 if(!values)return;const name=values[0].trim();
 if(!name||name.length>120||workoutExerciseDraft.length>=40)return lifeToast("Enter a name and keep the workout under 40 exercises.");
 workoutExerciseDraft.push(exerciseMake(name));exerciseRenderDraft();
}
function exercisePreviewText(e){
 const parts=[];if(e.sets!=null)parts.push(e.sets+" sets");if(e.reps!=null)parts.push(e.reps+" reps");if(e.minutes!=null)parts.push(e.minutes+" min");
 return e.name+(parts.length?" · "+parts.join(" / "):"");
}
function exerciseWorkoutSnapshot(){return workoutExerciseDraft.map(e=>({...e}))}
