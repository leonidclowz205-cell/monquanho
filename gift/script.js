const screenOrder = ["apology", "forgiveness", "intro", "daughter", "mother", "celebration"];

const screens = Array.from(document.querySelectorAll(".screen"));
const progressDots = Array.from(document.querySelectorAll(".progress-dot"));
const overlay = document.getElementById("response-overlay");
const responseText = document.getElementById("response-text");
const toast = document.getElementById("music-toast");
const music = document.getElementById("bg-music");
const canvas = document.getElementById("stardust");
const ctx = canvas.getContext("2d");

let activeScreen = "apology";
let isLocked = false;
let toastTimer = null;
let dpr = Math.min(window.devicePixelRatio || 1, 2);
let giftRunId = 0;
let noChoiceClicks = 0;
const rotatingPhotoState = new WeakMap();
let rotatingPhotoTimers = [];

const particleProfiles = {
    apology: { count: 44, speed: 0.25, alpha: 0.36, glow: 10, size: 1.2 },
    forgiveness: { count: 54, speed: 0.34, alpha: 0.45, glow: 12, size: 1.6 },
    intro: { count: 56, speed: 0.4, alpha: 0.48, glow: 14, size: 1.8 },
    daughter: { count: 64, speed: 0.46, alpha: 0.54, glow: 18, size: 2.1 },
    mother: { count: 66, speed: 0.48, alpha: 0.56, glow: 18, size: 2.2 },
    celebration: { count: 76, speed: 0.6, alpha: 0.68, glow: 24, size: 2.5 }
};

let particles = [];

class Particle {
    constructor(spawnAnywhere = true) {
        this.reset(spawnAnywhere);
    }

    reset(spawnAnywhere = false) {
        const profile = getParticleProfile(activeScreen);
        this.x = Math.random() * canvas.width;
        this.y = spawnAnywhere ? Math.random() * canvas.height : canvas.height + Math.random() * canvas.height * 0.16;
        this.size = (Math.random() * profile.size + 0.6) * dpr;
        this.speedY = (Math.random() * profile.speed + 0.12) * dpr;
        this.drift = (Math.random() - 0.5) * 0.38 * dpr;
        this.alpha = Math.random() * profile.alpha + 0.08;
    }

    update() {
        this.y -= this.speedY;
        this.x += this.drift;

        if (this.y < -16 || this.x < -24 || this.x > canvas.width + 24) {
            this.reset(false);
        }
    }

    draw() {
        const profile = getParticleProfile(activeScreen);

        ctx.save();
        ctx.globalAlpha = this.alpha;
        ctx.fillStyle = "#f7b8cb";
        ctx.shadowBlur = profile.glow * dpr;
        ctx.shadowColor = "#fff4fa";
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

function getParticleProfile(screenId) {
    return particleProfiles[screenId] || particleProfiles.apology;
}

function resizeCanvas() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
    ensureParticleCount();
}

function getDesiredParticleCount() {
    const profile = getParticleProfile(activeScreen);
    const viewportFactor = Math.max(0.62, Math.min(window.innerWidth / 1440, 1));
    return Math.max(24, Math.round(profile.count * viewportFactor));
}

function ensureParticleCount() {
    const desiredCount = getDesiredParticleCount();

    while (particles.length < desiredCount) {
        particles.push(new Particle(true));
    }

    if (particles.length > desiredCount) {
        particles.length = desiredCount;
    }
}

function animateParticles() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    particles.forEach((particle) => {
        particle.update();
        particle.draw();
    });

    requestAnimationFrame(animateParticles);
}

function showToast(message) {
    toast.textContent = message;
    toast.classList.add("is-visible");

    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
        toast.classList.remove("is-visible");
    }, 3600);
}

function updateProgressDots(screenId) {
    progressDots.forEach((dot) => {
        dot.classList.toggle("is-active", dot.dataset.dot === screenId);
    });
}

function showScreen(screenId) {
    if (!screenOrder.includes(screenId)) {
        return;
    }

    activeScreen = screenId;
    if (screenId !== "forgiveness") {
        resetForgivenessChoice();
    }
    screens.forEach((screen) => {
        screen.classList.toggle("active", screen.id === screenId);
    });
    updateProgressDots(screenId);
    ensureParticleCount();
    syncRotatingPhotos(screenId);
}

function showResponse(message, nextScreen) {
    responseText.textContent = message;
    overlay.setAttribute("aria-hidden", "false");
    overlay.classList.add("is-visible");

    window.setTimeout(() => {
        overlay.classList.remove("is-visible");
        overlay.setAttribute("aria-hidden", "true");
        showScreen(nextScreen);
        isLocked = false;
    }, 1700);
}

function getChoiceButtons() {
    return {
        yesButton: document.querySelector('.choice-button[data-choice="yes"]'),
        noButton: document.querySelector('.choice-button[data-choice="no"]')
    };
}

function moveNoChoiceButton() {
    const { noButton } = getChoiceButtons();
    const choiceGrid = document.querySelector("#forgiveness .choice-grid");

    if (!noButton || !choiceGrid) {
        return;
    }

    const gridRect = choiceGrid.getBoundingClientRect();
    const buttonRect = noButton.getBoundingClientRect();
    const isCompact = window.innerWidth <= 900;
    const horizontalLimit = isCompact
        ? Math.max(18, (gridRect.width - buttonRect.width) / 2 - 18)
        : Math.max(20, gridRect.width / 4 - buttonRect.width / 2 - 18);
    const verticalLimit = isCompact
        ? Math.max(16, gridRect.height / 5 - buttonRect.height / 2)
        : Math.max(20, (gridRect.height - buttonRect.height) / 2 - 12);
    const previousX = Number(noButton.dataset.dodgeX || 0);
    const previousY = Number(noButton.dataset.dodgeY || 0);
    let nextX = previousX;
    let nextY = previousY;
    let attempts = 0;

    while (attempts < 12) {
        nextX = (Math.random() * 2 - 1) * horizontalLimit;
        nextY = (Math.random() * 2 - 1) * verticalLimit;

        const movedFarEnough = Math.hypot(nextX - previousX, nextY - previousY) > 80;
        if (movedFarEnough) {
            break;
        }

        attempts += 1;
    }

    const nextRotation = `${Math.round((Math.random() * 20 - 10) * 10) / 10}deg`;

    noButton.dataset.dodgeX = `${nextX}`;
    noButton.dataset.dodgeY = `${nextY}`;
    noButton.style.setProperty("--dodge-x", `${nextX}px`);
    noButton.style.setProperty("--dodge-y", `${nextY}px`);
    noButton.style.setProperty("--dodge-r", nextRotation);
    noButton.classList.add("is-dodging");

    window.setTimeout(() => {
        noButton.classList.remove("is-dodging");
    }, 420);
}

function resetForgivenessChoice() {
    const { noButton } = getChoiceButtons();
    noChoiceClicks = 0;

    if (!noButton) {
        return;
    }

    noButton.textContent = "Không được";
    delete noButton.dataset.dodgeX;
    delete noButton.dataset.dodgeY;
    noButton.style.removeProperty("--dodge-x");
    noButton.style.removeProperty("--dodge-y");
    noButton.style.removeProperty("--dodge-r");
    noButton.classList.remove("is-dodging");
}

function handleNoChoiceClick(button) {
    noChoiceClicks += 1;

    if (noChoiceClicks <= 3) {
        moveNoChoiceButton();
        showToast(`Chưa được đâu chị oi, thử lại lần ${noChoiceClicks + 1} nhé.`);
        return;
    }

    button.textContent = "Có";
    button.style.removeProperty("--dodge-x");
    button.style.removeProperty("--dodge-y");
    button.style.removeProperty("--dodge-r");
    button.classList.remove("is-dodging");
    showResponse(button.dataset.response, button.dataset.next);
}

function startGift() {
    const currentRun = ++giftRunId;
    showScreen("daughter");

    music.volume = 1;
    if (music.networkState === HTMLMediaElement.NETWORK_NO_SOURCE || !music.currentSrc) {
        music.load();
    }

    const playAttempt = music.play();

    if (!playAttempt || typeof playAttempt.then !== "function") {
        showToast("Bản nhạc đã bắt đầu. Hãy để từng khoảnh khắc ôm lấy chị thật nhẹ.");
        return;
    }

    playAttempt
        .then(() => {
            if (currentRun !== giftRunId) {
                return;
            }

            showToast("Bản nhạc đã bắt đầu. Hãy để từng khoảnh khắc ôm lấy chị thật nhẹ.");
        })
        .catch(() => {
            if (currentRun !== giftRunId) {
                return;
            }

            showToast("Trang vẫn tiếp tục chạy. Nếu muốn có nhạc, hãy kiểm tra file audio/Beautiful In White.mp3.");
        });
}

function replayExperience() {
    giftRunId += 1;
    music.pause();
    music.currentTime = 0;
    overlay.classList.remove("is-visible");
    overlay.setAttribute("aria-hidden", "true");
    showScreen("apology");
    showToast("Hành trình được mở lại từ đầu.");
}

function handleActionClick(button) {
    const action = button.dataset.action;

    if (action === "goto") {
        showScreen(button.dataset.target);
    }

    if (action === "start-gift") {
        startGift();
    }

    if (action === "replay") {
        replayExperience();
    }
}

function setupButtonEvents() {
    document.querySelectorAll("[data-action]").forEach((button) => {
        button.addEventListener("click", () => handleActionClick(button));
    });

    document.querySelectorAll(".choice-button").forEach((button) => {
        button.addEventListener("click", () => {
            if (isLocked) {
                return;
            }

            if (button.dataset.choice === "no") {
                handleNoChoiceClick(button);
                return;
            }

            isLocked = true;
            showResponse(button.dataset.response, button.dataset.next);
        });
    });
}

function setupImageFallbacks() {
    document.querySelectorAll(".memory-photo").forEach((img) => {
        img.addEventListener("error", () => {
            const fallback = img.dataset.fallback;

            if (fallback && img.src !== fallback && !img.dataset.fallbackUsed) {
                img.dataset.fallbackUsed = "true";
                img.src = fallback;
                return;
            }

            const frame = img.closest(".photo-frame");
            if (frame) {
                frame.classList.add("is-fallback");
            }
        });

        img.addEventListener("load", () => {
            const frame = img.closest(".photo-frame");
            if (frame) {
                frame.classList.remove("is-fallback");
            }
        });
    });
}

function getRotationSources(img) {
    if (!img.dataset.rotation) {
        return [];
    }

    return img.dataset.rotation
        .split("|")
        .map((value) => value.trim())
        .filter(Boolean);
}

function swapRotatingPhoto(img, nextIndex) {
    const sources = getRotationSources(img);

    if (sources.length < 2) {
        return;
    }

    const currentState = rotatingPhotoState.get(img) || { index: 0 };
    const normalizedIndex = nextIndex % sources.length;
    const nextSource = sources[normalizedIndex];

    if (img.getAttribute("src") === nextSource) {
        rotatingPhotoState.set(img, { index: normalizedIndex });
        return;
    }

    img.classList.add("is-swapping");

    window.setTimeout(() => {
        img.src = nextSource;
        rotatingPhotoState.set(img, { index: normalizedIndex });
    }, 260);

    window.setTimeout(() => {
        img.classList.remove("is-swapping");
    }, 620);
}

function clearRotatingPhotoTimers() {
    rotatingPhotoTimers.forEach((timerId) => window.clearInterval(timerId));
    rotatingPhotoTimers = [];
}

function syncRotatingPhotos(screenId) {
    clearRotatingPhotoTimers();

    if (screenId !== "mother") {
        return;
    }

    document.querySelectorAll(".memory-photo[data-rotation]").forEach((img) => {
        const sources = getRotationSources(img);

        if (sources.length < 2) {
            return;
        }

        const currentState = rotatingPhotoState.get(img) || { index: 0 };
        rotatingPhotoState.set(img, currentState);

        const timerId = window.setInterval(() => {
            const latestState = rotatingPhotoState.get(img) || { index: 0 };
            swapRotatingPhoto(img, latestState.index + 1);
        }, 2400);

        rotatingPhotoTimers.push(timerId);
    });
}

function setupKeyboardShortcuts() {
    document.addEventListener("keydown", (event) => {
        if (event.key.toLowerCase() === "r" && activeScreen === "celebration") {
            replayExperience();
        }

        if (event.key === "Enter" && activeScreen === "intro") {
            startGift();
        }
    });
}

function preloadMissingImages() {
    document.querySelectorAll(".memory-photo").forEach((img) => {
        if (img.complete && img.naturalWidth === 0) {
            img.dispatchEvent(new Event("error"));
        }
    });
}

window.addEventListener("resize", resizeCanvas);

resizeCanvas();
setupButtonEvents();
setupImageFallbacks();
setupKeyboardShortcuts();
preloadMissingImages();
showScreen(activeScreen);
animateParticles();
