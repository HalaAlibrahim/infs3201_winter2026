const persistence = require('./persistence.js')
const crypto = require('crypto')
const emailSystem = require('./emailSystem.js')

const pending2FA = new Map()

function generate2FACode() {
    return Math.floor(100000 + Math.random() * 900000).toString()
}

async function getAllEmployees() {
    return await persistence.getAllEmployees()
}

async function getEmployee(id) {
    return await persistence.findEmployee(id)
}

async function startSession(username, password) {
    let securityInfo = await persistence.getUserSecurityInfo(username)
    if (securityInfo && securityInfo.locked) {
        return null
    }
    
    let result = await persistence.checkCredentials(username, password)
    if (!result) {
        return null
    }
    
    const twoFACode = generate2FACode()
    const tempSessionId = crypto.randomUUID()
    
    pending2FA.set(tempSessionId, {
        username: username,
        code: twoFACode,
        expiresAt: Date.now() + 3 * 60 * 1000,
        attempts: 0
    })
    
    await emailSystem.send2FACode(securityInfo.email, twoFACode, 3)
    
    return { sessionId: tempSessionId, requires2FA: true, duration: 3 * 60 }
}

async function verify2FA(tempSessionId, code) {
    const pending = pending2FA.get(tempSessionId)
    
    if (!pending) {
        return { success: false, message: "Session expired or invalid" }
    }
    
    if (Date.now() > pending.expiresAt) {
        pending2FA.delete(tempSessionId)
        return { success: false, message: "Code expired" }
    }
    
    pending.attempts++
    
    if (pending.code !== code) {
        if (pending.attempts >= 3) {
            let securityInfo = await persistence.getUserSecurityInfo(pending.username)
            await emailSystem.sendSuspiciousActivityAlert(securityInfo.email, 3)
            pending2FA.delete(tempSessionId)
            let locked = await persistence.incrementFailed2FAAttempts(pending.username)
            if (locked) {
                await emailSystem.sendAccountLockedNotification(securityInfo.email)
            }
            return { success: false, message: "Too many failed attempts. Account may be locked." }
        }
        pending2FA.set(tempSessionId, pending)
        return { success: false, message: "Invalid code", attemptsRemaining: 3 - pending.attempts }
    }
    
    const sessionId = crypto.randomUUID()
    await persistence.createSession(sessionId, 5 * 60, {
        user: pending.username
    })
    
    await persistence.resetFailed2FAAttempts(pending.username)
    pending2FA.delete(tempSessionId)
    
    return { success: true, sessionId, duration: 5 * 60 }
}

async function validSession(session) {
    let result = await persistence.getSessionData(session)
    return result != null
}

async function extendSession(session) {
    let extension = 5 * 60
    await persistence.extendSession(session, extension)
    return extension
}

async function logEvent(sessionId, url, method) {
    let sessionData = await persistence.getSessionData(sessionId)
    let username = ""
    if (sessionData) {
        username = sessionData.user
    }
    persistence.logEvent(username, url, method)
}

async function getEmployeeShifts(empId) {
    return await persistence.getEmployeeShifts(empId)
}

async function addEmployeeRecord(emp) {
    return await persistence.addEmployeeRecord(emp)
}

async function assignShift(empId, shiftId) {
    return await persistence.assignShift(empId, shiftId)
}

function computeShiftDuration(startTime, endTime) {
    const [startHour, startMinute] = startTime.split(":").map(Number);
    const [endHour, endMinute] = endTime.split(":").map(Number);
    const startTotalMinutes = startHour * 60 + startMinute;
    const endTotalMinutes = endHour * 60 + endMinute;
    return (endTotalMinutes - startTotalMinutes) / 60;
}

async function disconnectDatabase() {
    await persistence.disconnectDatabase()
}

async function updateEmployee(emp) {
    return await persistence.updateEmployee(emp)
}

async function addEmployeeDocument(employeeId, file) {
    if (file.mimetype !== 'application/pdf') {
        return { success: false, error: "Only PDF files are allowed" }
    }
    
    if (file.size > 2 * 1024 * 1024) {
        return { success: false, error: "File must be less than 2MB" }
    }
    
    return await persistence.addEmployeeDocument(employeeId, file.filename, file.originalname, file.size)
}

async function getEmployeeDocuments(employeeId) {
    return await persistence.getEmployeeDocuments(employeeId)
}

async function getDocumentByFilename(filename) {
    return await persistence.getDocumentByFilename(filename)
}

module.exports = {
    getAllEmployees, assignShift, addEmployeeRecord, getEmployeeShifts, disconnectDatabase,
    getEmployee, updateEmployee,
    startSession, validSession, extendSession, logEvent, verify2FA,
    addEmployeeDocument, getEmployeeDocuments, getDocumentByFilename
}