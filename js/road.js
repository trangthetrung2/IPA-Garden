// Road animation and experimental Driver.
import { getRoadIdentity } from "./account.js";
import { createDriver } from "./road-driver.js";
import { mountRoadScenery } from "./road-scenery.js";
let current = null;

export function openRoad(screen, truckSrc, onCity = () => {}) {
  closeRoad();
  const placeholder = screen.querySelector(".mini-game-placeholder");
  if (placeholder) placeholder.hidden = true;
  const root = document.createElement("div");
  root.className = "road-ui";
  root.innerHTML = `
    <div class="road-scene road-running" aria-label="Truck travelling to the city">
      <div class="road-sky"></div>
      <div class="road-hills"></div>
      <div class="road-trees"></div>
      <div class="road-ground"></div>
      <div class="road-truck road-arriving">
        <span aria-hidden="true">🚚</span><img alt="Truck" hidden>
      </div>
    </div>
    <div class="road-driver-slot"></div>
    <button class="road-city-button btn" type="button" disabled>To the city →</button>
  `;
  const scene = root.querySelector(".road-scene");
  const truck = root.querySelector(".road-truck");
  const image = truck.querySelector("img");
  const fallback = truck.querySelector("span");
  const button = root.querySelector(".road-city-button");
  const driver = createDriver(root.querySelector(".road-driver-slot"), getRoadIdentity);
  let active = true, phase = "arriving", timer = 0, driftTimer = 0;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function scheduleDrift() {
    if (!active || phase !== "idle" || reduced) return;
    driftTimer = window.setTimeout(() => {
      if (!active || phase !== "idle") return;
      // Small, smooth changes in cruising speed relative to the scrolling scene.
      const offset = (Math.random() * 2 - 1) * 2.2;
      truck.style.setProperty("--road-idle-left", (50 + offset).toFixed(2) + "%");
      truck.style.setProperty("--road-drift-duration", (0.65 + Math.random() * 0.3).toFixed(2) + "s");
      scheduleDrift();
    }, 1000 + Math.random() * 1000);
  }
  function arrived() {
    if (!active || phase !== "arriving") return;
    clearTimeout(timer);
    phase = "idle";
    truck.classList.remove("road-arriving");
    button.disabled = false;
    truck.classList.add("road-cruising");
    scheduleDrift();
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
    clearTimeout(driftTimer);
    driver.dispose();
    // Begin departure at the actual interpolated position, not at a fixed midpoint.
    truck.style.setProperty("--road-depart-start", getComputedStyle(truck).left);
    truck.classList.remove("road-cruising");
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
  let disposeScenery = () => {};
  current = () => {
    active = false;
    clearTimeout(timer);
    clearTimeout(driftTimer);
    driver.dispose();
    disposeScenery();
    truck.removeEventListener("animationend", finishAnimation);
    root.remove();
    if (placeholder) placeholder.hidden = false;
  };
  screen.append(root);
  disposeScenery = mountRoadScenery(scene);
  driver.start();
  if (reduced) arrived();
  else timer = window.setTimeout(arrived, 1750);
}

export function closeRoad() {
  const dispose = current;
  current = null;
  if (dispose) dispose();
}
