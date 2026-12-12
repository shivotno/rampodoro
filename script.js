const bell = new Audio("assets/notification_sound.mp3")
const buttonClickSound = new Audio("assets/button_click.mp3")

const timer = document.getElementById("time-display")
const phaseLabel = document.getElementById("phase-label")
const button = document.getElementById("start-btn")
const prevBtn = document.getElementById("prev-btn")
const nextBtn = document.getElementById("next-btn")
const focusTodayDisplay = document.getElementById("focus-today")
const blocksTodayDisplay = document.getElementById("blocks-today")
const resetBtn = document.getElementById("reset-btn")
const phaseDots = document.getElementById("phase-dots")

const taskForm = document.getElementById("task-form")
const taskInput = document.getElementById("task-input")
const taskList = document.getElementById("task-list")
const taskCount = document.getElementById("task-count")

const settingsBtn = document.getElementById("settings-btn")
const settingsPanel = document.getElementById("settings-panel")
const autoStartToggle = document.getElementById("auto-start-toggle")
const clickSoundToggle = document.getElementById("click-sound-toggle")
const bellSoundToggle = document.getElementById("bell-sound-toggle")
const volumeSlider = document.getElementById("volume-slider")
const durationInputs = document.querySelectorAll(".duration-input")
const resetDurationsBtn = document.getElementById("reset-durations-btn")

const MINUTE = 60*1000
const WARNING_TIME = 5*MINUTE
const DEFAULT_MINUTES = [5, 10, 15, 20, 10]
const PHASE_TYPES = ["work", "work", "work", "work", "break"]

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {})

const savedMinutes = loadMinutes()
const timeArray = PHASE_TYPES.map((type, i) => ({type, duration: savedMinutes[i]*MINUTE}))
const WORK_COUNT = timeArray.filter(phase => phase.type === "work").length

let phaseIndex = 0
let remainingTime = 0
let endTime = 0
// Zeitpunkt, ab dem der laufende Fokus-Block zuletzt gezählt wurde (0 = läuft nicht)
let runStart = 0
let intervalID = null
let warningSent = false

let stats = loadStats()
let tasks = loadTasks()

// Alte Zähler aus früheren Versionen aufräumen
localStorage.removeItem("cycleCount")
localStorage.removeItem("phaseCount")

// ---------- Einstellungen ----------

let autoStart = localStorage.getItem("autoStart") === "true"
let clickSoundOn = localStorage.getItem("clickSound") !== "false"
let bellSoundOn = localStorage.getItem("bellSound") !== "false"
let volume = localStorage.getItem("volume") === null ? 50 : Number(localStorage.getItem("volume"))

autoStartToggle.checked = autoStart
clickSoundToggle.checked = clickSoundOn
bellSoundToggle.checked = bellSoundOn
volumeSlider.value = volume
applyVolume()

autoStartToggle.addEventListener("change", () => {
    autoStart = autoStartToggle.checked
    localStorage.setItem("autoStart", autoStart)
})

clickSoundToggle.addEventListener("change", () => {
    clickSoundOn = clickSoundToggle.checked
    localStorage.setItem("clickSound", clickSoundOn)
})

bellSoundToggle.addEventListener("change", () => {
    bellSoundOn = bellSoundToggle.checked
    localStorage.setItem("bellSound", bellSoundOn)
})

volumeSlider.addEventListener("input", () => {
    volume = Number(volumeSlider.value)
    applyVolume()
    localStorage.setItem("volume", volume)
})

// Vorschau, sobald der Regler losgelassen wird
volumeSlider.addEventListener("change", () => playSound(bell))

durationInputs.forEach(input => {
    const i = Number(input.dataset.index)
    input.value = savedMinutes[i]
    input.addEventListener("change", () => {
        const minutes = Number(input.value)
        if (!isValidMinutes(minutes)) {
            input.value = timeArray[i].duration / MINUTE
            return
        }
        setDuration(i, minutes)
        saveDurations()
    })
})

resetDurationsBtn.addEventListener("click", () => {
    DEFAULT_MINUTES.forEach((minutes, i) => setDuration(i, minutes))
    durationInputs.forEach(input => input.value = DEFAULT_MINUTES[Number(input.dataset.index)])
    saveDurations()
})

function loadMinutes(){
    try {
        const saved = JSON.parse(localStorage.getItem("durations"))
        if (Array.isArray(saved) && saved.length === DEFAULT_MINUTES.length && saved.every(isValidMinutes)) {
            return saved
        }
    } catch {}
    return [...DEFAULT_MINUTES]
}

function isValidMinutes(minutes){
    return Number.isInteger(minutes) && minutes >= 1 && minutes <= 180
}

function setDuration(i, minutes){
    const oldDuration = timeArray[i].duration
    timeArray[i].duration = minutes*MINUTE
    // Aktuelle Phase nur anpassen, wenn sie noch nicht angefangen wurde
    if (i === phaseIndex && intervalID === null && remainingTime === oldDuration) {
        remainingTime = timeArray[i].duration
        showPhase()
    }
}

function saveDurations(){
    localStorage.setItem("durations", JSON.stringify(timeArray.map(phase => phase.duration / MINUTE)))
}

function applyVolume(){
    bell.volume = 0.5 * volume / 100
    buttonClickSound.volume = volume / 100
}

function playSound(audio){
    audio.currentTime = 0
    // Browser blockieren Audio ohne vorherige Nutzerinteraktion (z.B. nach Reload)
    audio.play().catch(() => {})
}

function setSettingsOpen(open){
    settingsPanel.hidden = !open
    settingsBtn.setAttribute("aria-expanded", open)
    // Fokus aus dem Panel nehmen, sonst greifen die Tastenkürzel nicht
    if (!open && settingsPanel.contains(document.activeElement)) document.activeElement.blur()
}

settingsBtn.addEventListener("click", () => setSettingsOpen(settingsPanel.hidden))

// Panel schließen bei Klick außerhalb
document.addEventListener("click", (event) => {
    if (!settingsPanel.hidden && !settingsPanel.contains(event.target) && event.target !== settingsBtn) {
        setSettingsOpen(false)
    }
})

// ---------- Tastenkürzel ----------

const keyButtons = {Space: button, ArrowLeft: prevBtn, ArrowRight: nextBtn}

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        setSettingsOpen(false)
        return
    }
    if (event.target.tagName === "INPUT" || event.ctrlKey || event.altKey || event.metaKey) return

    const target = keyButtons[event.code]
    if (target) {
        event.preventDefault()
        if (!event.repeat) {
            target.classList.add("key-down")
            target.click()
        }
    } else if (event.code === "KeyS" && !event.repeat) {
        setSettingsOpen(settingsPanel.hidden)
    }
})

document.addEventListener("keyup", (event) => {
    keyButtons[event.code]?.classList.remove("key-down")
})

// ---------- Statistik ----------

function todayString(){
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

function startOfToday(){
    return new Date().setHours(0, 0, 0, 0)
}

function loadStats(){
    try {
        const saved = JSON.parse(localStorage.getItem("stats"))
        if (saved && typeof saved.date === "string" && Number.isFinite(saved.focusMs) && Number.isInteger(saved.blocks)) {
            return saved
        }
    } catch {}
    return {date: todayString(), focusMs: 0, blocks: 0}
}

function saveStats(){
    localStorage.setItem("stats", JSON.stringify(stats))
}

// Um Mitternacht startet die Statistik neu, erledigte Aufgaben vom Vortag verschwinden
function checkNewDay(){
    const today = todayString()
    if (stats.date === today) return
    stats = {date: today, focusMs: 0, blocks: 0}
    saveStats()
    const openTasks = tasks.filter(task => !task.done)
    if (openTasks.length !== tasks.length) {
        tasks = openTasks
        saveTasks()
        renderTasks()
    }
}

// Gelaufene Fokuszeit bis `until` gutschreiben
function creditFocus(until){
    if (!runStart) return
    if (timeArray[phaseIndex].type === "work") {
        checkNewDay()
        stats.focusMs += Math.max(0, until - Math.max(runStart, startOfToday()))
        saveStats()
    }
    runStart = 0
}

function focusToday(){
    let ms = stats.focusMs
    if (intervalID !== null && runStart && timeArray[phaseIndex].type === "work") {
        ms += Math.max(0, Math.min(Date.now(), endTime) - Math.max(runStart, startOfToday()))
    }
    return ms
}

function formatDuration(ms){
    const totalMin = Math.floor(ms / MINUTE)
    const h = Math.floor(totalMin / 60)
    const min = totalMin % 60
    if (h === 0) return `${min} min`
    return min === 0 ? `${h} h` : `${h} h ${min} min`
}

function updateStats(){
    checkNewDay()
    focusTodayDisplay.textContent = formatDuration(focusToday())
    blocksTodayDisplay.textContent = stats.blocks
}

// Tab war im Hintergrund oder über Nacht offen
document.addEventListener("visibilitychange", () => {
    if (!document.hidden) updateStats()
})

// ---------- Aufgaben ----------

function loadTasks(){
    try {
        const saved = JSON.parse(localStorage.getItem("tasks"))
        if (Array.isArray(saved)) return saved.filter(task => task && typeof task.text === "string")
    } catch {}
    return []
}

function saveTasks(){
    localStorage.setItem("tasks", JSON.stringify(tasks))
}

function renderTasks(){
    taskList.replaceChildren(...tasks.map(task => {
        const item = document.createElement("li")
        item.classList.toggle("done", task.done)

        const label = document.createElement("label")
        const checkbox = document.createElement("input")
        checkbox.type = "checkbox"
        checkbox.checked = task.done
        checkbox.addEventListener("change", () => {
            task.done = checkbox.checked
            saveTasks()
            renderTasks()
        })
        const text = document.createElement("span")
        text.textContent = task.text
        label.append(checkbox, text)

        const deleteBtn = document.createElement("button")
        deleteBtn.className = "task-delete"
        deleteBtn.textContent = "×"
        deleteBtn.setAttribute("aria-label", `„${task.text}“ löschen`)
        deleteBtn.addEventListener("click", () => {
            tasks = tasks.filter(t => t !== task)
            saveTasks()
            renderTasks()
        })

        item.append(label, deleteBtn)
        return item
    }))

    const doneCount = tasks.filter(task => task.done).length
    taskCount.textContent = tasks.length ? `${doneCount} / ${tasks.length}` : ""
}

taskForm.addEventListener("submit", (event) => {
    event.preventDefault()
    const text = taskInput.value.trim()
    if (!text) return
    tasks.push({text, done: false})
    saveTasks()
    renderTasks()
    taskInput.value = ""
})

renderTasks()

// ---------- Timer ----------

resetBtn.addEventListener("click", resetState)
prevBtn.addEventListener("click", prevPhase)
nextBtn.addEventListener("click", nextPhase)

button.addEventListener("click", () => {
    if (clickSoundOn) playSound(buttonClickSound)
    if (intervalID === null) {
        if ("Notification" in window && Notification.permission === "default") {Notification.requestPermission()}
        startTimer()
    } else {
        remainingTime = Math.max(0, endTime - Date.now())
        stopTimer()
        button.textContent = "Start"
        saveState()
    }
})

const dots = timeArray.map(phase => {
    const dot = document.createElement("span")
    dot.className = phase.type === "break" ? "dot dot-break" : "dot"
    phaseDots.append(dot)
    return dot
})

// Erst alles lesen: showPhase() speichert den Zustand und würde "running" überschreiben
const wasRunning = loadState()
showPhase()
if (wasRunning) resumeTimer()

function formatTime(ms){
    const sec = Math.ceil(Math.max(0, ms) / 1000)
    const min = Math.floor(sec / 60)
    const rest = sec % 60
    return `${String(min).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
}

function canNotify(){
    return "Notification" in window && Notification.permission === "granted"
}

function updateTimeDisplay(){
    timer.textContent = formatTime(remainingTime)
    document.title = `Rampodoro - ${formatTime(remainingTime)}`
}

function startTimer(){
    endTime = Date.now() + remainingTime
    // Nach einem Reload läuft der Block weiter, dann bleibt der alte Startzeitpunkt
    if (!runStart) runStart = Date.now()
    button.textContent = "Pause"
    updateTimeDisplay()
    intervalID = setInterval(tick, 250)
    saveState()
}

function tick(){
    const restTime = endTime - Date.now()
    remainingTime = Math.max(0, restTime)
    updateTimeDisplay()
    updateStats()
    if (restTime < WARNING_TIME && !warningSent && timeArray[phaseIndex].duration > WARNING_TIME) {
        notify(`Noch ${WARNING_TIME/MINUTE} Minuten übrig!`)
        warningSent = true
    }
    if (restTime <= 0) completePhase()
}

function completePhase({resumed = false} = {}){
    const finishedPhase = timeArray[phaseIndex]
    if (bellSoundOn && !resumed) playSound(bell)
    nextPhase()
    const newPhase = timeArray[phaseIndex]

    if (finishedPhase.type === 'work') {
        checkNewDay()
        stats.blocks++
        saveStats()
        updateStats()
    }

    // Nur von Fokus-Block zu Fokus-Block automatisch weiter, nie in die Pause
    const autoStarting = !resumed && autoStart && finishedPhase.type === 'work' && newPhase.type === 'work'
    if (autoStarting) {
        startTimer()
    } else {
        saveState()
    }
    notifyPhaseEnd(finishedPhase, newPhase, autoStarting)
}

function notifyPhaseEnd(finishedPhase, newPhase, autoStarted){
    // Nur wenn der Tab im Hintergrund ist, sonst reicht die Glocke
    if (!document.hidden) return
    let body
    if (newPhase.type === 'break') {
        body = "Block geschafft – Zeit für die Pause!"
    } else if (finishedPhase.type === 'break') {
        body = `Pause vorbei – weiter mit Block ${phaseIndex+1}`
    } else {
        body = `Block ${phaseIndex+1} ${autoStarted ? "läuft" : "bereit"}`
    }
    notify(body)
}

// Android Chrome erlaubt kein `new Notification()`, dort geht es nur über den Service Worker
async function notify(body){
    if (!canNotify()) return
    try {
        const registration = await navigator.serviceWorker?.getRegistration()
        if (registration) {
            await registration.showNotification("Rampodoro", {body, icon: "assets/favicon.svg"})
            return
        }
    } catch {}
    try { new Notification("Rampodoro", {body}) } catch {}
}

function resumeTimer(){
    const restTime = endTime - Date.now()
    if (restTime > 0) {
        remainingTime = restTime
        startTimer()
        // Warnung wurde vor dem Reload schon verschickt
        warningSent = restTime < WARNING_TIME
    } else {
        // Phase ist abgelaufen, während der Tab zu war
        creditFocus(endTime)
        completePhase({resumed: true})
    }
}

function showPhase(){
    document.body.classList.toggle("break", timeArray[phaseIndex].type === 'break')
    warningSent = false
    button.textContent = "Start"
    updateTimeDisplay()
    if(timeArray[phaseIndex].type === 'work') {
        phaseLabel.textContent = `Focus - Block ${phaseIndex+1} / ${WORK_COUNT}`
    } else {
        phaseLabel.textContent = "Pause"
    }
    dots.forEach((dot, i) => {
        dot.classList.toggle("done", i < phaseIndex)
        dot.classList.toggle("current", i === phaseIndex)
    })
    saveState()
}

function stopTimer(){
    if (intervalID !== null) creditFocus(Math.min(Date.now(), endTime))
    clearInterval(intervalID)
    intervalID = null
    updateStats()
}

function nextPhase(){
    stopTimer()
    phaseIndex = (phaseIndex + 1) % timeArray.length
    remainingTime = timeArray[phaseIndex].duration
    showPhase()
}

function prevPhase(){
    stopTimer()
    phaseIndex = (phaseIndex - 1 + timeArray.length) % timeArray.length
    remainingTime = timeArray[phaseIndex].duration
    showPhase()
}

const STATE_KEYS = ["phaseIndex", "remainingTime", "running", "endTime", "runStart"]

function saveState(){
    localStorage.setItem("phaseIndex", phaseIndex)
    localStorage.setItem("remainingTime", remainingTime)
    localStorage.setItem("running", intervalID !== null)
    localStorage.setItem("endTime", endTime)
    localStorage.setItem("runStart", runStart)
}

function loadState(){
    phaseIndex = Number(localStorage.getItem("phaseIndex"))
    if (!(phaseIndex >= 0 && phaseIndex < timeArray.length)) phaseIndex = 0
    const savedTime = localStorage.getItem("remainingTime")
    remainingTime = savedTime === null ? timeArray[phaseIndex].duration : Number(savedTime)
    const running = localStorage.getItem("running") === "true"
    if (running) {
        endTime = Number(localStorage.getItem("endTime"))
        runStart = Number(localStorage.getItem("runStart")) || 0
    }
    updateStats()
    return running
}

// Setzt Fortschritt und heutige Statistik zurück, die Aufgaben bleiben
function resetState(){
    if (!confirm("Fortschritt und heutige Statistik wirklich zurücksetzen?")) return

    stopTimer()
    STATE_KEYS.forEach(key => localStorage.removeItem(key))

    stats = {date: todayString(), focusMs: 0, blocks: 0}
    saveStats()
    phaseIndex = 0
    remainingTime = timeArray[phaseIndex].duration

    updateStats()
    showPhase()
}
