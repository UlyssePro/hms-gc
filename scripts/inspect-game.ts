import fs from "fs";
import path from "path";

const saveFile = path.join(process.cwd(), ".champion-state.json");
const data = JSON.parse(fs.readFileSync(saveFile, "utf-8"));

for (const id of Object.keys(data)) {
  const g = data[id];
  console.log(`Partie: ${id}, Manche: ${g.manche}, Total questions: ${g.questions?.length}`);
  const byManchePoints: Record<string, number> = {};
  for (const q of g.questions ?? []) {
    const key = `${q.manche} - ${q.points}pt`;
    byManchePoints[key] = (byManchePoints[key] || 0) + 1;
  }
  console.log("Questions par manche et points:", byManchePoints);
}
