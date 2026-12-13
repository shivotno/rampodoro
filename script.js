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

const statsBtn = document.getElementById("stats-btn")
const statsPanel = document.getElementById("stats-panel")
const rangeButtons = document.querySelectorAll(".range-btn")
const historyChart = document.getElementById("history-chart")
const rangeFocusDisplay = document.getElementById("range-focus")
const rangeAverageDisplay = document.getElementById("range-average")
const rangeBlocksDisplay = document.getElementById("range-blocks")
const streakDisplay = document.getElementById("streak")
const bestDayDisplay = document.getElementById("best-day")
const totalFocusDisplay = document.getElementById("total-focus")
const totalBlocksDisplay = document.getElementById("total-blocks")

const MINUTE = 60*1000
const WARNING_TIME = 5*MINUTE
const DEFAULT_MINUTES = [5, 10, 15, 20, 10]
const PHASE_TYPES = ["work", "work", "work", "work", "break"]
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/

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
// Fokuszeit und Blöcke pro Tag, z.B. {"2026-12-13": {focusMs, blocks}}
let dailyLog = loadDailyLog()
let tasks = loadTasks()
saveStats()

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

// ---------- Panels ----------

const panels = [
    {panel: settingsPanel, toggle: settingsBtn},
    {panel: statsPanel, toggle: statsBtn},
]

function setPanelOpen(panel, open){
    for (const entry of panels) {
        const isOpen = entry.panel === panel ? open : false
        entry.panel.hidden = !isOpen
        entry.toggle.setAttribute("aria-expanded", isOpen)
        // Fokus aus dem Panel nehmen, sonst greifen die Tastenkürzel nicht
        if (!isOpen && entry.panel.contains(document.activeElement)) document.activeElement.blur()
    }
    if (panel === statsPanel && open) renderHistory()
}

function togglePanel(panel){
    setPanelOpen(panel, panel.hidden)
}

function closePanels(){
    panels.forEach(({panel}) => setPanelOpen(panel, false))
}

panels.forEach(({panel, toggle}) => toggle.addEventListener("click", () => togglePanel(panel)))

// Panel schließen bei Klick außerhalb
document.addEventListener("click", (event) => {
    for (const {panel, toggle} of panels) {
        if (!panel.hidden && !panel.contains(event.target) && !toggle.contains(event.target)) {
            setPanelOpen(panel, false)
        }
    }
})

// ---------- Tastenkürzel ----------

const keyButtons = {Space: button, ArrowLeft: prevBtn, ArrowRight: nextBtn}

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        closePanels()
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
        togglePanel(settingsPanel)
    } else if (event.code === "KeyT" && !event.repeat) {
        togglePanel(statsPanel)
    }
})

document.addEventListener("keyup", (event) => {
    keyButtons[event.code]?.classList.remove("key-down")
})

// ---------- Statistik ----------

function dateKey(date = new Date()){
    return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

function parseDateKey(key){
    const [y, m, d] = key.split("-").map(Number)
    return new Date(y, m - 1, d)
}

function startOfToday(){
    return new Date().setHours(0, 0, 0, 0)
}

function isValidDay(day){
    return day && Number.isFinite(day.focusMs) && Number.isInteger(day.blocks)
}

function loadStats(){
    try {
        const saved = JSON.parse(localStorage.getItem("stats"))
        if (isValidDay(saved) && DAY_KEY.test(saved.date)) return saved
    } catch {}
    return {date: dateKey(), focusMs: 0, blocks: 0}
}

function loadDailyLog(){
    try {
        const saved = JSON.parse(localStorage.getItem("dailyLog"))
        if (saved && typeof saved === "object" && !Array.isArray(saved)) {
            return Object.fromEntries(Object.entries(saved).filter(([key, day]) => DAY_KEY.test(key) && isValidDay(day)))
        }
    } catch {}
    return {}
}

// Der heutige Tag steht in `stats` und wird ins Tagesprotokoll gespiegelt
function saveStats(){
    localStorage.setItem("stats", JSON.stringify(stats))
    dailyLog[stats.date] = {focusMs: stats.focusMs, blocks: stats.blocks}
    localStorage.setItem("dailyLog", JSON.stringify(dailyLog))
}

function addToDay(key, focusMs, blocks){
    if (key === stats.date) {
        stats.focusMs += focusMs
        stats.blocks += blocks
    } else {
        const day = dailyLog[key] || {focusMs: 0, blocks: 0}
        dailyLog[key] = {focusMs: day.focusMs + focusMs, blocks: day.blocks + blocks}
    }
}

// Um Mitternacht startet die Tagesstatistik neu, erledigte Aufgaben vom Vortag verschwinden
function checkNewDay(){
    const today = dateKey()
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

// Gelaufene Fokuszeit bis `until` gutschreiben, über Mitternacht auf die Tage verteilt
function creditFocus(until){
    if (!runStart) return
    if (timeArray[phaseIndex].type === "work") {
        checkNewDay()
        let start = runStart
        while (start < until) {
            const day = new Date(start)
            const nextMidnight = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime()
            const end = Math.min(until, nextMidnight)
            addToDay(dateKey(day), end - start, 0)
            start = end
        }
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
    if (!statsPanel.hidden) renderHistory({onlyIfChanged: true})
}

// ---------- Verlauf ----------

const RANGES = ["week", "month", "year"]
let statsRange = RANGES.includes(localStorage.getItem("statsRange")) ? localStorage.getItem("statsRange") : "week"
let lastHistoryKey = ""

rangeButtons.forEach(btn => btn.addEventListener("click", () => {
    statsRange = btn.dataset.range
    localStorage.setItem("statsRange", statsRange)
    renderHistory()
}))

// Tagesprotokoll inkl. des gerade laufenden Blocks
function currentLog(){
    return {...dailyLog, [stats.date]: {focusMs: focusToday(), blocks: stats.blocks}}
}

function isActiveDay(day){
    return day && (day.focusMs >= MINUTE || day.blocks > 0)
}

function shortLabel(text){
    return text.replace(".", "")
}

// Balken des gewählten Zeitraums, ältester zuerst
function buildBuckets(log){
    const now = new Date()
    const buckets = []
    if (statsRange === "year") {
        for (let i = 11; i >= 0; i--) {
            const month = new Date(now.getFullYear(), now.getMonth() - i, 1)
            const prefix = dateKey(month).slice(0, 7)
            const bucket = {
                start: month,
                axis: shortLabel(month.toLocaleDateString("de-DE", {month: "short"})).slice(0, 3),
                title: month.toLocaleDateString("de-DE", {month: "long", year: "numeric"}),
                focusMs: 0,
                blocks: 0,
            }
            for (const [key, day] of Object.entries(log)) {
                if (key.startsWith(prefix)) {
                    bucket.focusMs += day.focusMs
                    bucket.blocks += day.blocks
                }
            }
            buckets.push(bucket)
        }
    } else {
        const count = statsRange === "month" ? 30 : 7
        for (let i = count - 1; i >= 0; i--) {
            const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
            const day = log[dateKey(date)] || {focusMs: 0, blocks: 0}
            let axis
            if (statsRange === "week") axis = shortLabel(date.toLocaleDateString("de-DE", {weekday: "short"}))
            else axis = i % 7 === 0 ? `${date.getDate()}.${date.getMonth()+1}.` : ""
            buckets.push({
                start: date,
                axis,
                title: i === 0 ? "Heute" : date.toLocaleDateString("de-DE", {weekday: "short", day: "numeric", month: "short"}),
                focusMs: day.focusMs,
                blocks: day.blocks,
            })
        }
    }
    return buckets
}

// Gitterabstand, sodass höchstens 4 Linien entstehen
function gridStep(maxMs){
    const steps = [5, 10, 15, 30, 60, 120, 180, 300, 600, 1200, 1800, 3000, 6000, 12000]
    for (const minutes of steps) {
        if (maxMs / (minutes*MINUTE) <= 4) return minutes*MINUTE
    }
    return steps[steps.length - 1]*MINUTE
}

function blocksLabel(blocks){
    return blocks === 1 ? "1 Block" : `${blocks} Blöcke`
}

function daysLabel(days){
    return days === 1 ? "1 Tag" : `${days} Tage`
}

function currentStreak(log){
    const date = new Date()
    // Heute zählt erst, wenn schon fokussiert wurde – bis dahin läuft die Serie von gestern weiter
    if (!isActiveDay(log[dateKey(date)])) date.setDate(date.getDate() - 1)
    let days = 0
    while (isActiveDay(log[dateKey(date)])) {
        days++
        date.setDate(date.getDate() - 1)
    }
    return days
}

function renderHistory({onlyIfChanged = false} = {}){
    const log = currentLog()
    const today = log[stats.date]
    const key = `${statsRange}|${stats.date}|${Math.floor(today.focusMs / MINUTE)}|${today.blocks}`
    if (onlyIfChanged && key === lastHistoryKey) return
    lastHistoryKey = key

    rangeButtons.forEach(btn => btn.setAttribute("aria-pressed", btn.dataset.range === statsRange))

    const buckets = buildBuckets(log)
    renderChart(buckets)

    // Zusammenfassung für den Zeitraum
    const rangeFocus = buckets.reduce((sum, b) => sum + b.focusMs, 0)
    const rangeBlocks = buckets.reduce((sum, b) => sum + b.blocks, 0)
    const activeKeys = Object.keys(log).filter(k => isActiveDay(log[k])).sort()
    // Durchschnitt erst ab dem ersten genutzten Tag, sonst verwässern leere Tage vor der ersten Nutzung
    const rangeStart = buckets[0].start.getTime()
    const firstUse = activeKeys.length ? parseDateKey(activeKeys[0]).getTime() : startOfToday()
    const countedDays = Math.round((startOfToday() - Math.max(rangeStart, firstUse)) / (24*60*MINUTE)) + 1
    rangeFocusDisplay.textContent = formatDuration(rangeFocus)
    rangeAverageDisplay.textContent = formatDuration(rangeFocus / Math.max(1, countedDays))
    rangeBlocksDisplay.textContent = rangeBlocks

    // Werte über die gesamte Zeit
    const days = Object.entries(log)
    const best = days.reduce((top, entry) => entry[1].focusMs > (top?.[1].focusMs ?? 0) ? entry : top, null)
    streakDisplay.textContent = daysLabel(currentStreak(log))
    bestDayDisplay.textContent = best && best[1].focusMs >= MINUTE
        ? `${formatDuration(best[1].focusMs)} (${parseDateKey(best[0]).toLocaleDateString("de-DE", {day: "numeric", month: "short", year: "numeric"})})`
        : "–"
    totalFocusDisplay.textContent = formatDuration(days.reduce((sum, [, day]) => sum + day.focusMs, 0))
    totalBlocksDisplay.textContent = days.reduce((sum, [, day]) => sum + day.blocks, 0)
}

function renderChart(buckets){
    const maxMs = Math.max(...buckets.map(b => b.focusMs))
    const step = gridStep(Math.max(maxMs, 5*MINUTE))
    const top = Math.max(step, Math.ceil(maxMs / step) * step)

    historyChart.setAttribute("aria-label", statsRange === "year" ? "Fokuszeit pro Monat" : "Fokuszeit pro Tag")
    historyChart.dataset.range = statsRange

    const plot = document.createElement("div")
    plot.className = "chart-plot"

    for (let value = step; value <= top; value += step) {
        const line = document.createElement("div")
        line.className = "gridline"
        line.style.bottom = `${value / top * 100}%`
        const label = document.createElement("span")
        const minutes = value / MINUTE
        label.textContent = minutes < 60 ? `${minutes}m` : `${(minutes / 60).toLocaleString("de-DE")}h`
        line.append(label)
        plot.append(line)
    }

    const bars = document.createElement("div")
    bars.className = "bars"
    const axis = document.createElement("div")
    axis.className = "chart-axis"

    const tooltip = document.createElement("div")
    tooltip.className = "chart-tooltip"
    tooltip.hidden = true

    buckets.forEach((bucket, i) => {
        const col = document.createElement("div")
        col.className = "bar-col"
        col.tabIndex = 0
        const detail = `${formatDuration(bucket.focusMs)} · ${blocksLabel(bucket.blocks)}`
        col.setAttribute("aria-label", `${bucket.title}: ${detail}`)
        if (i === buckets.length - 1) col.classList.add("current")

        const bar = document.createElement("div")
        bar.className = "bar"
        if (bucket.focusMs > 0) {
            // Auch kurze Fokuszeit soll sichtbar bleiben
            bar.style.height = `max(3px, ${bucket.focusMs / top * 100}%)`
        }
        col.append(bar)

        // Tooltip nur direkt über dem Balken bzw. bei Tastatur-Fokus
        const show = () => showTooltip(tooltip, col, bucket.title, detail)
        const hide = () => tooltip.hidden = true
        bar.addEventListener("pointerenter", show)
        bar.addEventListener("pointerleave", (event) => {
            // Auf Touch-Geräten bleibt der Tooltip nach dem Antippen stehen, bis woanders getippt wird
            if (event.pointerType !== "touch") hide()
        })
        col.addEventListener("focus", () => { if (col.matches(":focus-visible")) show() })
        col.addEventListener("blur", hide)
        bars.append(col)

        const label = document.createElement("span")
        label.textContent = bucket.axis
        axis.append(label)
    })

    plot.append(bars)
    // Antippen neben einen Balken blendet den Tooltip aus
    historyChart.onpointerdown = (event) => {
        if (!event.target.classList.contains("bar")) tooltip.hidden = true
    }
    const children = [plot, axis, tooltip]
    if (maxMs === 0) {
        const empty = document.createElement("p")
        empty.className = "chart-empty"
        empty.textContent = "Noch keine Fokuszeit in diesem Zeitraum"
        children.push(empty)
    }
    historyChart.replaceChildren(...children)
}

function showTooltip(tooltip, col, title, detail){
    const heading = document.createElement("strong")
    heading.textContent = title
    tooltip.replaceChildren(heading, document.createTextNode(detail))
    tooltip.hidden = false
    // Mittig über dem Balken, aber nicht über den Rand des Diagramms hinaus
    const chartRect = historyChart.getBoundingClientRect()
    const colRect = col.getBoundingClientRect()
    const half = tooltip.offsetWidth / 2
    const center = colRect.left - chartRect.left + colRect.width / 2
    tooltip.style.left = `${Math.min(Math.max(center, half), chartRect.width - half)}px`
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
    // Bei geschlossenem Tab kann der Block schon gestern geendet haben
    const finishedAt = endTime
    if (bellSoundOn && !resumed) playSound(bell)
    nextPhase()
    const newPhase = timeArray[phaseIndex]

    if (finishedPhase.type === 'work') {
        checkNewDay()
        addToDay(dateKey(new Date(Math.min(finishedAt, Date.now()))), 0, 1)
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

    stats = {date: dateKey(), focusMs: 0, blocks: 0}
    saveStats()
    phaseIndex = 0
    remainingTime = timeArray[phaseIndex].duration

    updateStats()
    showPhase()
}
