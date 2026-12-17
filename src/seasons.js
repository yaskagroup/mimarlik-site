import {
  Sun,
  Moon,
  Leaf,
  Snowflake,
  Flower2,
  Trees,
  ChevronDown,
  Check,
  createElement,
} from "lucide";

const films = [
  ["spring", "Frühling", Flower2],
  ["summer", "Sommer", Sun],
  ["autumn", "Herbst", Leaf],
  ["winter", "Winter", Snowflake],
  ["evening", "Abend", Moon],
];
const icon = (i) =>
  createElement(i, { width: 16, height: 16, "stroke-width": 1.65 }).outerHTML;

export function seasonFilm(value) {
  const film = films.find(([key]) => key === value);
  if (!film) return null;
  const [key, title, symbol] = film;
  return { key, title, symbol, path: "media/seasons/" + key };
}

export function weatherMenu(current) {
  const title = current?.title ?? "Jahreszeit";
  const option = ([key, label, symbol]) => {
    const active = current?.key === key;
    return `<button data-go="season-${key}" aria-pressed="${active}">${icon(symbol)}${label}${active ? icon(Check) : ""}</button>`;
  };
  return `<details name="filters" class="weather"><summary aria-label="Jahreszeit und Licht · ${title}" title="Jahreszeit und Licht">${icon(current?.symbol ?? Trees)}<span>${title}</span>${icon(ChevronDown)}</summary><div class="weather-options">${films.map(option).join("")}${current ? '<button data-go="season-default">Ohne Jahreszeit</button>' : ""}</div></details>`;
}
