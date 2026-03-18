const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const scoreElement = document.getElementById('score-value');
const statusElement = document.getElementById('status-message');

let width, height;
let lastTime = 0;
let score = 0;

// Game State
let gameActive = true;
const players = {}; // cid -> Player
const turrets = []; 
const projectiles = [];
const enemies = [];
const particles = [];

// Configuration
const HUB_ENDPOINT = 'http://localhost:3000';

function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = width;
    canvas.height = height;
    recalculateTurretPositions();
}

window.addEventListener('resize', resize);
resize();

function initGame() {
    console.log("Initializing Skyline Defense...");
    
    // Attempt to connect to Hub
    if (typeof GameLink !== 'undefined') {
        GameLink.connect('Skyline Defense', HUB_ENDPOINT);
        
        GameLink.onConnectionEvent((event) => {
            if (event.type === 'connect') {
                handlePlayerConnect(event.id);
            } else if (event.type === 'disconnect') {
                handlePlayerDisconnect(event.id);
            }
        });
        
        GameLink.onInput(handleInput);
    } else {
        console.warn("GameLink SDK not found. Hub integration disabled or waiting for connection.");
        statusElement.innerText = "NO HUB CONNECTION / RUNNING STANDALONE";
        
        // Setup a mock player for testing if no hub
        handlePlayerConnect('local-test');
    }
    
    requestAnimationFrame(gameLoop);
}

function handlePlayerConnect(cid) {
    statusElement.classList.add('hidden');
    players[cid] = {
        id: cid,
        color: getRandomNeonColor(),
        angle: -Math.PI / 2, // pointing up
        lastFireTime: 0
    };
    recalculateTurretPositions();
    console.log(`Player connected: ${cid}`);
}

function handlePlayerDisconnect(cid) {
    delete players[cid];
    recalculateTurretPositions();
    if (Object.keys(players).length === 0) {
        statusElement.classList.remove('hidden');
        statusElement.innerText = "WAITING FOR PLAYERS...";
    }
    console.log(`Player disconnected: ${cid}`);
}

function recalculateTurretPositions() {
    const playerIds = Object.keys(players);
    const count = playerIds.length;
    if (count === 0) return;
    
    const spacing = width / (count + 1);
    playerIds.forEach((id, index) => {
        players[id].x = spacing * (index + 1);
        players[id].y = height - 50; // Near bottom
    });
}

function handleInput(payload) {
    const cid = payload.controllerId;
    const player = players[cid];
    if (!player) return;
    
    const input = payload.inputData.input;
    const state = payload.inputData.state;
    const value = payload.inputData.value;
    const isPressed = state === 'pressed';
    
    if (input === 'joystick' && state === 'move') {
        // value.x and value.y are -1 to 1.
        // Convert to angle.
        if (Math.abs(value.x) > 0.1 || Math.abs(value.y) > 0.1) {
            // Negate value.y to flip the vertical range
            player.angle = Math.atan2(-value.y, value.x);
            
            // Limit angle to point upwards (between 0 and -Math.PI)
            if (player.angle > 0) {
                // If pointing down, snap to horizontal
                player.angle = value.x > 0 ? 0 : -Math.PI; 
            }
        }
    }
    
    // Support D-Pad
    if (input === 'dpad_left' && isPressed) player.angle -= 0.2;
    if (input === 'dpad_right' && isPressed) player.angle += 0.2;
    if (input === 'dpad_up' && isPressed) player.angle = -Math.PI/2;
    
    // Clamp manually if using dpad
    if (player.angle > 0) player.angle = 0;
    if (player.angle < -Math.PI) player.angle = -Math.PI;
    
    if ((input === 'button_a' || input === 'button_b' || input === 'button_x' || input === 'button_y') && isPressed) {
        fireProjectile(player);
    }
}

function fireProjectile(player) {
    const now = performance.now();
    if (now - player.lastFireTime < 150) return; // Fire rate limit
    player.lastFireTime = now;
    
    const speed = 15;
    projectiles.push({
        x: player.x + Math.cos(player.angle) * 30, // fire from tip of barrel
        y: player.y + Math.sin(player.angle) * 30,
        vx: Math.cos(player.angle) * speed,
        vy: Math.sin(player.angle) * speed,
        color: player.color,
        life: 100 // frames
    });
}

function getRandomNeonColor() {
    const colors = ['#00f3ff', '#ff00ea', '#fffb00', '#00ff00', '#ff5500'];
    return colors[Math.floor(Math.random() * colors.length)];
}

function spawnEnemy() {
    const x = Math.random() * width;
    const y = -50;
    const speed = 1 + Math.random() * 2; // slow falling
    enemies.push({
        x: x,
        y: y,
        vx: (Math.random() - 0.5) * 0.5,
        vy: speed,
        radius: 6,
        color: '#ff0055'
    });
}

function spawnExplosion(x, y, color) {
    for (let i = 0; i < 20; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 5 + 2;
        particles.push({
            x: x,
            y: y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 20 + Math.random() * 30,
            color: color,
            alpha: 1
        });
    }
}

function update(dt) {
    // Enemy Spawning
    if (Math.random() < 0.02) { // roughly 1.2 per second at 60fps
        spawnEnemy();
    }

    // Update projectiles
    for (let i = projectiles.length - 1; i >= 0; i--) {
        const p = projectiles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life--;
        if (p.life <= 0 || p.x < 0 || p.x > width || p.y < 0) {
            projectiles.splice(i, 1);
        }
    }
    
    // Update enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        e.x += e.vx;
        e.y += e.vy;
        
        // hit the ground/city
        if (e.y > height - 100) {
            spawnExplosion(e.x, e.y, '#ff0055');
            enemies.splice(i, 1);
            // Deduct score or handle game over logic
            score = Math.max(0, score - 50);
            scoreElement.innerText = score;
            continue;
        }
    }
    
    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life--;
        p.alpha = p.life / 50; 
        if (p.life <= 0) {
            particles.splice(i, 1);
        }
    }
    
    // Collisions: Projectile vs Enemy
    for (let i = projectiles.length - 1; i >= 0; i--) {
        const p = projectiles[i];
        let hit = false;
        for (let j = enemies.length - 1; j >= 0; j--) {
            const e = enemies[j];
            const dx = p.x - e.x;
            const dy = p.y - e.y;
            const dist = Math.sqrt(dx*dx + dy*dy);
            
            if (dist < e.radius + 6) { // collision
                // boom
                spawnExplosion(e.x, e.y, p.color);
                enemies.splice(j, 1);
                hit = true;
                score += 100;
                scoreElement.innerText = score;
                break; // projectil is destroyed
            }
        }
        if (hit) {
            projectiles.splice(i, 1);
        }
    }
}

function drawBackground() {
    // Fill background
    ctx.fillStyle = '#0a0a0f';
    ctx.fillRect(0, 0, width, height);
    
    // Draw simple grid
    ctx.strokeStyle = 'rgba(0, 243, 255, 0.05)';
    ctx.lineWidth = 1;
    const gridSize = 50;
    ctx.beginPath();
    for(let x = 0; x <= width; x += gridSize) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
    }
    for(let y = 0; y <= height; y += gridSize) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
    }
    ctx.stroke();
    
    // Draw city skyline silhouette
    ctx.fillStyle = '#11111a';
    ctx.beginPath();
    ctx.moveTo(0, height);
    
    // Procedural but consistent city skyline
    let cx = 0;
    while(cx < width) {
        // pseudo random based on position so it doesn't jitter
        let bWidth = 50 + (Math.sin(cx * 0.05) * 40 + 40);
        let bHeight = 100 + (Math.cos(cx * 0.01) * 100 + 100);
        
        ctx.lineTo(cx, height - bHeight);
        ctx.lineTo(cx + bWidth, height - bHeight);
        cx += bWidth;
    }
    ctx.lineTo(width, height);
    ctx.fill();
    
    // Add glow to skyline
    ctx.strokeStyle = 'rgba(0, 243, 255, 0.3)';
    ctx.lineWidth = 2;
    ctx.stroke();
}

function render() {
    drawBackground();
    
    // Render Players (Turrets)
    Object.values(players).forEach(p => {
        ctx.fillStyle = '#222';
        ctx.shadowBlur = 15;
        ctx.shadowColor = p.color;
        
        // Base dome
        ctx.beginPath();
        ctx.arc(p.x, p.y + 10, 25, Math.PI, 0);
        ctx.fill();
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.stroke();
        
        // Barrel
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y + 10);
        ctx.lineTo(p.x + Math.cos(p.angle) * 40, (p.y + 10) + Math.sin(p.angle) * 40);
        ctx.stroke();
        
        // Center node
        ctx.shadowBlur = 10;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y + 10, 8, 0, Math.PI * 2);
        ctx.fill();
        
        ctx.shadowBlur = 0; // reset
    });
    
    // Render Projectiles
    projectiles.forEach(p => {
        ctx.fillStyle = '#ffffff';
        ctx.shadowBlur = 10;
        ctx.shadowColor = p.color;
        ctx.beginPath();
        // elongated projectile
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fill();
        
        // Trail
        ctx.beginPath();
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4;
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 2, p.y - p.vy * 2);
        ctx.stroke();
        
        ctx.shadowBlur = 0;
    });
    
    // Render Enemies
    enemies.forEach(e => {
        ctx.fillStyle = '#ffffff';
        ctx.shadowBlur = 15;
        ctx.shadowColor = e.color;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y + 10);
        ctx.lineTo(e.x - 6, e.y - 10);
        ctx.lineTo(e.x + 6, e.y - 10);
        ctx.fill();
        
        // core
        ctx.fillStyle = e.color;
        ctx.beginPath();
        ctx.arc(e.x, e.y - 2, 4, 0, Math.PI*2);
        ctx.fill();
        
        ctx.shadowBlur = 0;
    });
    
    // Render Particles
    particles.forEach(p => {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2 + Math.random()*2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
    });
}

function gameLoop(timestamp) {
    const dt = timestamp - lastTime;
    lastTime = timestamp;
    
    if (gameActive) {
        update(dt);
        render();
    }
    
    requestAnimationFrame(gameLoop);
}

// Start
initGame();
