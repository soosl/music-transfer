import { find } from "../backend/integrations/youtube/search.js";
const cases: [string, string, string, number][] = [
  ["Coldplay", "Yellow", "Parachutes", 267],
  ["Adele", "Hello", "25", 295],
  ["Nirvana", "Come As You Are", "Nevermind", 219],
  ["Radiohead", "Creep", "Pablo Honey", 238],
  ["Кино", "Группа крови", "Группа крови", 285],
  ["Земфира", "Искала", "Прости меня моя любовь", 215],
  ["Daft Punk", "One More Time", "Discovery", 320],
  ["Queen", "Bohemian Rhapsody", "A Night at the Opera", 355],
  ["Metallica", "Nothing Else Matters", "Metallica", 388],
  ["The Weeknd", "Blinding Lights", "After Hours", 200],
];
if (process.argv.includes("--live"))
  for (const [artist, title, album, seconds] of cases) {
    const m = await find({
      id: "sample",
      title,
      artists: [artist],
      album,
      seconds,
      url: "",
    });
    console.log(
      title,
      m.status,
      m.choices
        .slice(0, 2)
        .map((t) => [t.title, t.artists.join(), t.album, t.seconds, t.score]),
    );
  }
