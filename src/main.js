import * as THREE from 'three'
import { HandLandmarker, FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'

document.body.style.margin = '0'
document.body.style.padding = '0'
document.body.style.overflow = 'hidden'
document.body.style.background = 'black'

// three.js setup 
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000)
camera.position.z = 5

const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.domElement.style.position = 'fixed'
renderer.domElement.style.top = '0'
renderer.domElement.style.left = '0'
renderer.domElement.style.zIndex = '2'
renderer.domElement.style.pointerEvents = 'none'
document.body.appendChild(renderer.domElement)

// creates canvas 
const labelCanvas = document.createElement('canvas')
labelCanvas.style.position = 'fixed'
labelCanvas.style.top = '0'
labelCanvas.style.left = '0'
labelCanvas.style.width = '100vw'
labelCanvas.style.height = '100vh'
labelCanvas.style.zIndex = '4'
labelCanvas.style.pointerEvents = 'none'
labelCanvas.width = window.innerWidth
labelCanvas.height = window.innerHeight
document.body.appendChild(labelCanvas)
const ctx = labelCanvas.getContext('2d')

// cam feed
const video = document.createElement('video')
video.autoplay = true
video.style.position = 'fixed'
video.style.top = '0'
video.style.left = '0'
video.style.width = '100vw'
video.style.height = '100vh'
video.style.objectFit = 'cover'
video.style.zIndex = '0'
video.style.transform = 'scaleX(-1)'
document.body.appendChild(video)

navigator.mediaDevices.getUserMedia({
  video: { width: { ideal: 1280 }, height: { ideal: 720 } }
}).then(stream => {
  video.srcObject = stream
  video.onloadeddata = () => startTracking()
})

// loads gif 
const character = document.createElement('img')
character.src = 'public/tungnobg.gif'
character.style.position = 'fixed'
character.style.zIndex = '3'
character.style.width = '350px'
character.style.pointerEvents = 'none'
character.style.display = 'none'
character.style.transition = 'filter 0.4s ease'
document.body.appendChild(character)

// fixed canvas 
const frozenCanvas = document.createElement('canvas')
frozenCanvas.style.position = 'fixed'
frozenCanvas.style.zIndex = '3'
frozenCanvas.style.width = '350px'
frozenCanvas.style.height = '350px'
frozenCanvas.style.pointerEvents = 'none'
frozenCanvas.style.display = 'none'
frozenCanvas.style.transition = 'filter 0.4s ease'
frozenCanvas.width = 350
frozenCanvas.height = 350
document.body.appendChild(frozenCanvas)
const frozenCtx = frozenCanvas.getContext('2d')

// loading screen 
const loadingOverlay = document.createElement('div')
loadingOverlay.style.cssText = `
  position: fixed; top: 0; left: 0;
  width: 100vw; height: 100vh;
  background: black;
  z-index: 200;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: monospace;
  color: white;
  font-size: 16px;
  letter-spacing: 0.08em;
`
const loadingText = document.createElement('span')
loadingText.textContent = '> loading...'
loadingOverlay.appendChild(loadingText)
document.body.appendChild(loadingOverlay)

let loadingDots = 0
const loadingInterval = setInterval(() => {
  loadingDots = (loadingDots + 1) % 4
  loadingText.textContent = '> loading' + '.'.repeat(loadingDots)
}, 400)

// instructions overlay 
const instructionsOverlay = document.createElement('div')
instructionsOverlay.style.cssText = `
  position: fixed;
  bottom: 24px; right: 24px;
  z-index: 10;
  font-family: monospace;
  color: white;
  font-size: 13px;
  line-height: 1.9;
  display: none;
  background: rgba(0,0,0,0.55);
  padding: 16px 22px 14px;
  border-left: 2px solid rgba(255,255,255,0.25);
`
instructionsOverlay.innerHTML = `
  <div style="letter-spacing:0.12em; margin-bottom:10px; font-size:12px; opacity:0.5;">[ hand gestures ]</div>
  ✊ &nbsp;fist &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&mdash; freeze<br>
  🖐 &nbsp;open palm &nbsp;&nbsp;&nbsp;&mdash; unfreeze<br>
  ✌️ &nbsp;peace sign &nbsp;&nbsp;&mdash; aura on<br>
  🤞 crossed fingers &mdash; aura off<br>
  <div style="margin-top:14px; opacity:0.45; cursor:pointer; letter-spacing:0.06em;" id="understand-btn">i understand</div>
`
document.body.appendChild(instructionsOverlay)

document.getElementById('understand-btn').addEventListener('click', () => {
  instructionsOverlay.style.display = 'none'
})


let isFrozen = false
let auraMode = false
let currentExpression = 'neutral'
let gifScreenX = 0
let gifScreenY = 0
let colorPhase = 0
let gestureCooldown = 0

// holds expressions 
let lastStrongExpression = 'neutral'
let holdFramesLeft = 0
const EXPRESSION_HOLD_FRAMES = {
  happy:     8,
  sad:       40,
  angry:     40,
  disgusted: 8,
  surprised: 8,
  neutral:   8
}

// mood aura 
const GLOW_COLORS = {
  happy:     { css: '255, 215, 0',   three: 0xFFD700 },
  sad:       { css: '68, 102, 255',  three: 0x4466FF },
  angry:     { css: '255, 34, 0',    three: 0xFF2200 },
  disgusted: { css: '68, 204, 68',   three: 0x44CC44 },
  surprised: { css: '255, 100, 255', three: 0xFF64FF },
  neutral:   null
}

const auraParticles = []
let maskMeshes = []
let angryRing = null
let currentGlowIntensity = 0
let targetGlowIntensity = 0
let currentGlowColor = '255,255,255'


function updateGlow() {
  if (!auraMode || currentExpression === 'neutral') {
    targetGlowIntensity = 0
  } else {
    colorPhase += 0.04
    targetGlowIntensity = 20 + Math.sin(colorPhase) * 10
    const cfg = GLOW_COLORS[currentExpression]
    if (cfg) currentGlowColor = cfg.css
  }

  currentGlowIntensity += (targetGlowIntensity - currentGlowIntensity) * 0.08

  if (currentGlowIntensity > 0.5) {
    const g = currentGlowIntensity
    const glowStr = `
      drop-shadow(0 0 ${g}px rgba(${currentGlowColor}, 1))
      drop-shadow(0 0 ${g * 2}px rgba(${currentGlowColor}, 0.7))
      drop-shadow(0 0 ${g * 3}px rgba(${currentGlowColor}, 0.4))
    `
    character.style.filter = glowStr
    frozenCanvas.style.filter = glowStr
  } else {
    character.style.filter = 'none'
    frozenCanvas.style.filter = 'none'
  }
}


function freezeGif() {
  if (isFrozen) return
  isFrozen = true
  frozenCtx.clearRect(0, 0, 350, 350)
  frozenCtx.drawImage(character, 0, 0, 350, 350)
  character.style.display = 'none'
  frozenCanvas.style.display = 'block'
}

function unfreezeGif() {
  if (!isFrozen) return
  isFrozen = false
  character.style.display = 'block'
  frozenCanvas.style.display = 'none'
}

function setCharacterPosition(x, y) {
  gifScreenX = x
  gifScreenY = y
  character.style.left    = x + 'px'
  character.style.top     = y + 'px'
  frozenCanvas.style.left = x + 'px'
  frozenCanvas.style.top  = y + 'px'
}

// hand gestures 
function isFist(lm) {
  const tips = [8, 12, 16, 20]
  const mcps = [5,  9, 13, 17]
  let curled = 0
  tips.forEach((tip, i) => { if (lm[tip].y > lm[mcps[i]].y) curled++ })
  return curled >= 3
}

function isOpenPalm(lm) {
  const tips = [8, 12, 16, 20]
  const mcps = [5,  9, 13, 17]
  let extended = 0
  tips.forEach((tip, i) => { if (lm[tip].y < lm[mcps[i]].y) extended++ })
  return extended >= 3
}

function isPeaceSign(lm) {
  const indexUp   = lm[8].y  < lm[5].y
  const middleUp  = lm[12].y < lm[9].y
  const ringDown  = lm[16].y > lm[13].y
  const pinkyDown = lm[20].y > lm[17].y
  return indexUp && middleUp && ringDown && pinkyDown
}

function isCrossedFingers(lm) {
  const dx = Math.abs(lm[8].x - lm[12].x)
  const indexUp  = lm[8].y < lm[5].y
  const middleUp = lm[12].y < lm[9].y
  return indexUp && middleUp && dx < 0.03
}

// expressions 
function detectExpression(blendshapes) {
  if (!blendshapes || blendshapes.length === 0) return 'neutral'
  const cats = blendshapes[0]?.categories || []
  const get = name => cats.find(c => c.categoryName === name)?.score || 0

  const smileL    = get('mouthSmileLeft')
  const smileR    = get('mouthSmileRight')
  const browDownL = get('browDownLeft')
  const browDownR = get('browDownRight')
  const jawOpen   = get('jawOpen')
  const sneerL    = get('noseSneerLeft')
  const sneerR    = get('noseSneerRight')
  const frownL    = get('mouthFrownLeft')
  const frownR    = get('mouthFrownRight')
  const cheekPuff = get('cheekPuff')
  const eyeWideL  = get('eyeWideLeft')
  const eyeWideR  = get('eyeWideRight')


  let raw = 'neutral'
  if (jawOpen > 0.35 && (eyeWideL + eyeWideR) > 0.3)           raw = 'surprised'
  else if ((browDownL + browDownR) > 0.7)                        raw = 'angry'
  else if ((sneerL + sneerR) > 0.3 || cheekPuff > 0.3)          raw = 'disgusted'
  else if ((frownL + frownR) > 0.3 && (smileL + smileR) < 0.2)  raw = 'sad'
  else if (smileL > 0.25 && smileR > 0.25)                      raw = 'happy'


  if (raw !== 'neutral') {
    lastStrongExpression = raw
    holdFramesLeft = EXPRESSION_HOLD_FRAMES[raw]
    return raw
  }


  if (holdFramesLeft > 0) {
    holdFramesLeft--
    return lastStrongExpression
  }

  return 'neutral'
}


function screenToWorld(sx, sy) {
  return new THREE.Vector3(
     (sx / window.innerWidth  - 0.5) * 10,
    -(sy / window.innerHeight - 0.5) * 10,
    0
  )
}

function toWorldFace(lm) {
  return new THREE.Vector3(
    -(lm.x - 0.5) * 10,
    -(lm.y - 0.5) * 10,
    lm.z * 5
  )
}

// face box 
function buildFaceBox(faceLandmarks) {
  maskMeshes.forEach(m => {
    scene.remove(m)
    m.geometry.dispose()
    m.material.dispose()
  })
  maskMeshes = []
  if (!auraMode) return

  const perimeterIndices = [
    10, 338, 297, 332, 284, 251, 389, 356,
    454, 323, 361, 288, 397, 365, 379, 378,
    400, 377, 152, 148, 176, 149, 150, 136,
    172, 58, 132, 93, 234, 127, 162, 21,
    54, 103, 67, 109
  ]

  let minX =  Infinity, maxX = -Infinity
  let minY =  Infinity, maxY = -Infinity

  perimeterIndices.forEach(i => {
    const p = toWorldFace(faceLandmarks[i])
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.y < minY) minY = p.y
    if (p.y > maxY) maxY = p.y
  })

  const padX = (maxX - minX) * 0.08
  const padY = (maxY - minY) * 0.08
  minX -= padX; maxX += padX
  minY -= padY; maxY += padY

  const corners = [
    new THREE.Vector3(minX, minY, 0.1),
    new THREE.Vector3(maxX, minY, 0.1),
    new THREE.Vector3(maxX, maxY, 0.1),
    new THREE.Vector3(minX, maxY, 0.1),
    new THREE.Vector3(minX, minY, 0.1),
  ]

  const boxColor = GLOW_COLORS[currentExpression]
    ? GLOW_COLORS[currentExpression].three
    : 0xffffff

  const offsets = []
  for (let i = -2; i <= 2; i++) {
    for (let j = -2; j <= 2; j++) {
      if (Math.abs(i) + Math.abs(j) <= 2) offsets.push([i * 0.01, j * 0.01])
    }
  }

  offsets.forEach(([dx, dy]) => {
    const shifted = corners.map(p => new THREE.Vector3(p.x + dx, p.y + dy, p.z))
    const geo = new THREE.BufferGeometry().setFromPoints(shifted)
    const mat = new THREE.LineBasicMaterial({
      color: boxColor,
      transparent: true,
      opacity: 0.2,
      depthTest: false
    })
    const line = new THREE.Line(geo, mat)
    line.renderOrder = 999
    scene.add(line)
    maskMeshes.push(line)
  })
}

// anger 
function updateAngryRing() {
  if (currentExpression === 'angry' && auraMode) {
    if (!angryRing) {
      const geo = new THREE.TorusGeometry(1.5, 0.06, 8, 64)
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff2200,
        transparent: true,
        opacity: 0.8
      })
      angryRing = new THREE.Mesh(geo, mat)
      scene.add(angryRing)
    }
    const pos = screenToWorld(gifScreenX + 175, gifScreenY + 175)
    angryRing.position.set(pos.x, pos.y, 0)
    angryRing.scale.setScalar(1 + Math.sin(colorPhase * 2) * 0.2)
    angryRing.material.opacity = 0.5 + Math.sin(colorPhase * 2) * 0.3
  } else {
    if (angryRing) {
      scene.remove(angryRing)
      angryRing.geometry.dispose()
      angryRing.material.dispose()
      angryRing = null
    }
  }
}

// surprise 
function spawnConfetti() {
  if (currentExpression !== 'surprised' || !auraMode) return
  const cx = gifScreenX + 175
  const cy = gifScreenY + 175
  const colors = [0xFF64FF, 0xFFD700, 0x00FFFF, 0xFF4444, 0x44FF44]

  for (let i = 0; i < 5; i++) {
    const color = colors[Math.floor(Math.random() * colors.length)]
    const geo = new THREE.PlaneGeometry(0.12, 0.06)
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide
    })
    const mesh = new THREE.Mesh(geo, mat)
    const pos = screenToWorld(cx, cy)
    mesh.position.set(
      pos.x + (Math.random() - 0.5) * 3,
      pos.y + (Math.random() - 0.5) * 3,
      (Math.random() - 0.5)
    )
    mesh.userData.vx = (Math.random() - 0.5) * 0.07
    mesh.userData.vy = (Math.random() - 0.5) * 0.07
    mesh.userData.life = 1.0
    mesh.userData.decay = 0.008 + Math.random() * 0.008
    scene.add(mesh)
    auraParticles.push(mesh)
  }
}

function updateParticles() {
  for (let i = auraParticles.length - 1; i >= 0; i--) {
    const p = auraParticles[i]
    p.position.x += p.userData.vx
    p.position.y += p.userData.vy
    p.userData.vy -= 0.001
    p.rotation.z  += 0.1
    p.rotation.x  += 0.05
    p.userData.life -= p.userData.decay
    p.material.opacity = p.userData.life

    if (p.userData.life <= 0) {
      scene.remove(p)
      p.geometry.dispose()
      p.material.dispose()
      auraParticles.splice(i, 1)
    }
  }
}


function drawLabels(faceLandmarks) {
  ctx.clearRect(0, 0, labelCanvas.width, labelCanvas.height)
  if (!auraMode) return

  const titleX = gifScreenX + 175
  const titleY = gifScreenY - 20
  ctx.font = 'bold 22px monospace'
  ctx.textAlign = 'center'
  const titleText = "Tung Tung Tung's Aura"
  const tm = ctx.measureText(titleText)
  ctx.fillStyle = 'rgba(0,0,0,0.6)'
  ctx.fillRect(titleX - tm.width / 2 - 8, titleY - 22, tm.width + 16, 28)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(titleText, titleX, titleY)

  if (faceLandmarks) {
    const nose = faceLandmarks[4]
    const ex = (1 - nose.x) * window.innerWidth
    const ey = nose.y * window.innerHeight - 130
    const expText = currentExpression.toUpperCase()
    ctx.font = 'bold 16px monospace'
    const em = ctx.measureText(expText)
    ctx.fillStyle = 'rgba(0,0,0,0.7)'
    ctx.fillRect(ex - em.width / 2 - 10, ey - 20, em.width + 20, 28)
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 2
    ctx.strokeRect(ex - em.width / 2 - 10, ey - 20, em.width + 20, 28)
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.fillText(expText, ex, ey)
  }
}


async function startTracking() {
  const vision = await FilesetResolver.forVisionTasks(
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
  )

  const handLandmarker = await HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
      delegate: 'GPU'
    },
    numHands: 2,
    runningMode: 'VIDEO',
    minHandDetectionConfidence: 0.7,
    minHandPresenceConfidence: 0.7,
    minTrackingConfidence: 0.7
  })

  const faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
      delegate: 'GPU'
    },
    numFaces: 1,
    runningMode: 'VIDEO',
    minFaceDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5,
    outputFaceBlendshapes: true
  })

  clearInterval(loadingInterval)
  loadingOverlay.style.display = 'none'
  instructionsOverlay.style.display = 'block'

  function detect() {
    const now = performance.now()
    gestureCooldown = Math.max(0, gestureCooldown - 1)


    const faceResults = faceLandmarker.detectForVideo(video, now)
    let faceLandmarks = null

    if (faceResults.faceLandmarks.length > 0) {
      faceLandmarks = faceResults.faceLandmarks[0]
      const nose = faceLandmarks[1]
      const faceX = (1 - nose.x) * window.innerWidth
      const faceY = nose.y * window.innerHeight
      const lc = faceLandmarks[234]
      const rc = faceLandmarks[454]
      const faceWidth = Math.abs(lc.x - rc.x) * window.innerWidth

      setCharacterPosition(faceX + faceWidth * 0.8, faceY - 175)

      if (!isFrozen) character.style.display = 'block'
      else frozenCanvas.style.display = 'block'

      if (auraMode) {
        currentExpression = detectExpression(faceResults.faceBlendshapes)
        buildFaceBox(faceLandmarks)
        if (currentExpression === 'surprised') spawnConfetti()
      }

    } else {
      character.style.display = 'none'
      frozenCanvas.style.display = 'none'
    }


    const handResults = handLandmarker.detectForVideo(video, now)
    if (handResults.landmarks.length > 0) {
      const hand = handResults.landmarks[0]

      if (isFist(hand)) freezeGif()
      else if (isOpenPalm(hand)) unfreezeGif()

      if (gestureCooldown === 0) {
        if (isPeaceSign(hand) && !auraMode) {
          auraMode = true
          gestureCooldown = 60
          console.log('Aura mode ON')
        } else if (isCrossedFingers(hand) && auraMode) {
          auraMode = false
          currentExpression = 'neutral'
          holdFramesLeft = 0
          character.style.filter = 'none'
          frozenCanvas.style.filter = 'none'
          auraParticles.forEach(p => {
            scene.remove(p)
            p.geometry.dispose()
            p.material.dispose()
          })
          auraParticles.length = 0
          maskMeshes.forEach(m => {
            scene.remove(m)
            m.geometry.dispose()
            m.material.dispose()
          })
          maskMeshes = []
          gestureCooldown = 60
          console.log('Aura mode OFF')
        }
      }
    }

    updateGlow()
    updateParticles()
    updateAngryRing()
    drawLabels(faceLandmarks)

    requestAnimationFrame(detect)
  }

  detect()
}

function animate() {
  requestAnimationFrame(animate)
  renderer.render(scene, camera)
}

animate()