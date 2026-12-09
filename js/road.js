// Road is animation-only: no microphone, speech, or conversation API.
let current = null;

export function openRoad(screen, truckSrc, onCity = () => {}) {
  closeRoad();
  const placeholder = screen.querySelector(".mini-game-placeholder");
  if (placeholder) placeholder.hidden = true;
  const root = document.createElement("div");
  root.className = "road-ui";
  root.innerHTML = `
    <div class="road-scene" aria-label="Truck travelling to the city">
      <div class="road-sky"></div>
      <div class="road-hills"></div>
      <div class="road-trees"></div>
      <div class="road-ground"></div>
      <div class="road-truck road-arriving">
        <span aria-hidden="true">🚚</span><img alt="Truck" hidden>
      </div>
    </div>
    <button class="road-city-button btn" type="button" disabled>To the city →</button>
  `;
  const scene = root.querySelector(".road-scene");
  const truck = root.querySelector(".road-truck");
  const image = truck.querySelector("img");
  const fallback = truck.querySelector("span");
  const button = root.querySelector("button");
  let active = true, phase = "arriving", timer = 0;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function arrived() {
    if (!active || phase !== "arriving") return;
    clearTimeout(timer);
    phase = "idle";
    truck.classList.remove("road-arriving");
    button.disabled = false;
    scene.classList.add("road-running");
  }
  function departed() {
    if (!active || phase !== "departing") return;
    clearTimeout(timer);
    phase = "done";
    onCity();
  }
  function finishAnimation(event) {
    if (event.target !== truck) return;
    if (event.animationName === "road-arrive") arrived();
    if (event.animationName === "road-depart") departed();
  }
  truck.addEventListener("animationend", finishAnimation);
  button.addEventListener("click", () => {
    if (!active || phase !== "idle") return;
    phase = "departing";
    button.disabled = true;
    truck.classList.add("road-departing");
    if (reduced) departed();
    else timer = window.setTimeout(departed, 1750);
  });
  image.addEventListener("load", () => {
    if (!active) return;
    image.hidden = false;
    fallback.hidden = true;
  });
  image.addEventListener("error", () => {
    image.hidden = true;
    fallback.hidden = false;
  });
  if (truckSrc) image.src = truckSrc;
  current = () => {
    active = false;
    clearTimeout(timer);
    truck.removeEventListener("animationend", finishAnimation);
    root.remove();
    if (placeholder) placeholder.hidden = false;
  };
  screen.append(root);
  if (reduced) arrived();
  else timer = window.setTimeout(arrived, 1750);
}

export function closeRoad() {
  const dispose = current;
  current = null;
  if (dispose) dispose();
}
