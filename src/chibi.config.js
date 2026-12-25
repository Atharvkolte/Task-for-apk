// Add src/assets/<character>/happy.png to register a new character.
// Optional poses use the happy image when missing. Other supported extensions work too.
export const defaultCharacter = "chopper";
const poses = {
  happy: "happy",
  running: "running",
  done: "done",
  relaxed: "relaxed",
};

const images = import.meta.glob("./assets/*/*.{png,webp,gif,jpg,jpeg,svg}", {
  eager: true,
  import: "default",
});

const folders = new Map();
for (const [path, url] of Object.entries(images)) {
  const [, , folder, file] = path.split("/");
  if (!folders.has(folder)) folders.set(folder, new Map());
  const stem = file.slice(0, file.lastIndexOf(".")).toLowerCase();
  folders.get(folder).set(stem, url);
}

export const characters = [];
for (const [id, files] of folders) {
  const happy = files.get(poses.happy);
  if (!happy) continue;
  characters.push({
    id,
    name: id.replace(/[-_]+/g, " ").replace(/(^| )\S/g, letter => letter.toUpperCase()),
    happy,
    running: files.get(poses.running) || happy,
    done: files.get(poses.done) || happy,
    relaxed: files.get(poses.relaxed) || happy,
  });
}
