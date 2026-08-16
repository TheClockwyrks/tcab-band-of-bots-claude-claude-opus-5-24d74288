export class Input {
  keys = new Set<string>();
  pressed = new Set<string>();
  released = new Set<string>();
  mouse = { x: 0, y: 0, left: false, right: false, leftPressed: false, rightPressed: false };
  wheel = 0;
  private el: HTMLElement;

  constructor(el: HTMLElement) {
    this.el = el;
    addEventListener("keydown", (e) => {
      if (e.repeat) return;
      const k = norm(e.code);
      if (BLOCK.has(k)) e.preventDefault();
      this.keys.add(k);
      this.pressed.add(k);
    });
    addEventListener("keyup", (e) => {
      const k = norm(e.code);
      this.keys.delete(k);
      this.released.add(k);
    });
    addEventListener("blur", () => { this.keys.clear(); this.mouse.left = false; this.mouse.right = false; });
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    el.addEventListener("mousemove", (e) => {
      const r = el.getBoundingClientRect();
      this.mouse.x = e.clientX - r.left;
      this.mouse.y = e.clientY - r.top;
    });
    el.addEventListener("mousedown", (e) => {
      e.preventDefault();
      if (e.button === 0) { this.mouse.left = true; this.mouse.leftPressed = true; }
      if (e.button === 2) { this.mouse.right = true; this.mouse.rightPressed = true; }
    });
    addEventListener("mouseup", (e) => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
    });
    el.addEventListener("wheel", (e) => { e.preventDefault(); this.wheel += e.deltaY; }, { passive: false });
  }

  down(k: string) { return this.keys.has(k); }
  hit(k: string) { return this.pressed.has(k); }
  anyHit() { return this.pressed.size > 0 || this.mouse.leftPressed; }

  endFrame() {
    this.pressed.clear();
    this.released.clear();
    this.mouse.leftPressed = false;
    this.mouse.rightPressed = false;
    this.wheel = 0;
  }
}

const BLOCK = new Set(["Space", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Slash"]);
function norm(code: string) { return code; }
