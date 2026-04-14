const express = require('express')
const handlebars = require('express-handlebars')
const cookieParser = require('cookie-parser')
const multer = require('multer')
const path = require('path')
const fs = require('fs')
const business = require('./business.js')

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, 'uploads/')
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9)
        cb(null, uniqueSuffix + path.extname(file.originalname))
    }
})

const upload = multer({ 
    storage: storage,
    limits: { fileSize: 2 * 1024 * 1024 }
})

app = express()
app.set('view engine', 'hbs')
app.set('views', __dirname + "/template")
app.engine('hbs', handlebars.engine())
app.use('/public', express.static(__dirname + "/static"))
app.use(express.urlencoded({extended: false}))
app.use(cookieParser())

app.use(async (req, res, next) => {
    if (req.url.startsWith('/public') || req.url.startsWith('/uploads')) {
        next()
        return
    }
    let sessionId = req.cookies.session
    await business.logEvent(sessionId, req.url, req.method)
    next()
})

app.post('/login', async (req, res) => {
    let username = req.body.username
    let password = req.body.password

    let sessionDetails = await business.startSession(username, password)
    if (!sessionDetails) {
        res.redirect('/login?msg=Invalid username/password')
        return
    }
    
    if (sessionDetails.requires2FA) {
        res.cookie('temp_session', sessionDetails.sessionId, { maxAge: sessionDetails.duration * 1000 })
        res.redirect('/2fa')
        return
    }
    
    res.cookie('session', sessionDetails.sessionId, { maxAge: sessionDetails.duration * 1000 })
    res.redirect('/')
})

app.post('/verify-2fa', async (req, res) => {
    let tempSessionId = req.cookies.temp_session
    let code = req.body.code
    
    if (!tempSessionId) {
        res.redirect('/login?msg=Session expired')
        return
    }
    
    let result = await business.verify2FA(tempSessionId, code)
    
    if (result.success) {
        res.cookie('session', result.sessionId, { maxAge: result.duration * 1000 })
        res.clearCookie('temp_session')
        res.redirect('/')
    } else {
        res.redirect(`/2fa?msg=${encodeURIComponent(result.message)}&attempts=${result.attemptsRemaining || ''}`)
    }
})

app.get('/2fa', (req, res) => {
    let message = req.query.msg || ""
    let attempts = req.query.attempts
    res.render('2fa', { message, attempts, layout: undefined })
})

app.get('/login', (req, res) => {
    let message = req.query.msg
    if (!message) {
        message = ""
    }
    res.render('login', {
        message,
        layout: undefined
    })
})

app.get('/logout', async (req, res) => {
    let sessionId = req.cookies.session
    if (sessionId) {
        res.clearCookie('session')
        res.clearCookie('temp_session')
    }
    res.redirect('/login?msg=You have been logged out')
})

app.use(async (req, res, next) => {
    if (req.url === '/login' || req.url === '/2fa' || req.url === '/verify-2fa' || req.url.startsWith('/public')) {
        next()
        return
    }
    
    let sessionId = req.cookies.session
    if (!sessionId) {
        res.redirect('/login?msg=You must be logged in')
        return
    }
    let valid = await business.validSession(sessionId)
    if (!valid) {
        res.redirect('/login?msg=Session not valid')
        return
    }
    let validTime = await business.extendSession(sessionId)
    res.cookie('session', sessionId, { maxAge: validTime * 1000 })
    next()
})

app.get('/', async (req, res) => {
    let empList = await business.getAllEmployees()
    res.render('landing', { empList, layout: undefined })
})

app.get('/employee/:eid', async (req, res) => {
    let employeeDetails = await business.getEmployee(req.params.eid)
    let shifts = await business.getEmployeeShifts(req.params.eid)
    let documents = await business.getEmployeeDocuments(req.params.eid)
    for (let s of shifts) {
        s.startEarly = s.startTime < '12:00'
        s.endEarly = s.endTime < '12:00'
    }
    res.render('single_employee', { employeeDetails, shifts, documents, layout: undefined })
})

app.get('/edit/:eid', async (req, res) => {
    let employeeDetails = await business.getEmployee(req.params.eid)
    res.render('edit_employee', { employeeDetails, layout: undefined })    
})

app.post('/update-employee', async (req, res) => {
    let employeeId = req.body.id.trim()
    let employeeName = req.body.name.trim()
    let employeePhone = req.body.phone.trim()
    if (employeeName == '' || employeePhone == '') {
        res.send("Form inputs invalid....")
        return
    }
    let result = await business.updateEmployee({
        employeeId, employeeName, employeePhone
    })
    if (result === "OK") {
        res.redirect("/")
    }
    else {
        res.send("Error updating employee record")
    }
})

app.post('/upload-document/:eid', upload.single('document'), async (req, res) => {
    if (!req.file) {
        res.send("No file uploaded")
        return
    }
    
    let result = await business.addEmployeeDocument(req.params.eid, req.file)
    if (result.success) {
        res.redirect(`/employee/${req.params.eid}`)
    } else {
        fs.unlinkSync(req.file.path)
        res.send(`Error: ${result.error}`)
    }
})

app.get('/download-document/:filename', async (req, res) => {
    let filename = req.params.filename
    let doc = await business.getDocumentByFilename(filename)
    
    if (!doc) {
        res.status(404).send("Document not found")
        return
    }
    
    let filepath = path.join(__dirname, 'uploads', filename)
    if (fs.existsSync(filepath)) {
        res.download(filepath, doc.originalName)
    } else {
        res.status(404).send("File not found")
    }
})

app.get('/logout', async (req, res) => {
    res.clearCookie('session')
    res.redirect('/login?msg=Logged out successfully')
})

app.listen(8000)