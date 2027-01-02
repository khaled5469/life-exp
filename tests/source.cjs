const fs=require("node:fs"),path=require("node:path");
const modules=["core","health","wearable","watch-transfer","finance-state","calendar-eva","finance","data","profile","eva-learning","eva-development","location-core","location-capture","location-diary","location-route","ui"];
function readAppSource(){return modules.map(name=>fs.readFileSync(path.join(__dirname,"..","assets",name+".js"),"utf8")).join("\n")}
module.exports={readAppSource,modules};
