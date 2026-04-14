const fs = require('fs/promises')
const mongodb = require('mongodb')
const crypto = require('crypto')

let cachedClient = undefined
let cachedDb = undefined

async function getDatabase() {
    if (cachedDb) {
        return cachedDb
    }
    cachedClient = new mongodb.MongoClient('mongodb+srv://60300910_db:12class34@cluster0.otaptz3.mongodb.net/')
    await cachedClient.connect()
    cachedDb = cachedClient.db('Lab12')
    return cachedDb
}

async function disconnectDatabase() {
    if (!cachedClient) {
        return
    }
    cachedClient.close()
}

async function getAllEmployees() {
    let db = await getDatabase()
    let employeesCollection = db.collection('employees')
    let result = employeesCollection.find()
    return result.toArray()
}

async function findEmployee(empId) {
    let db = await getDatabase()
    let employeesCollection = db.collection('employees')
    let result = employeesCollection.findOne({_id: new mongodb.ObjectId(empId)})
    return result
}

async function findShift(shiftId) {
    let db = await getDatabase()
    let shiftCollection = db.collection('shifts')
    let shift = shiftCollection.findOne({shiftId: shiftId})
    return shift
}

async function getEmployeeShifts(empId) {
    let db = await getDatabase()
    let empObjectId = new mongodb.ObjectId(empId)
    let shiftCollection = db.collection('shifts')
    let shiftDetails = shiftCollection.find(
        {employees: empObjectId}
    ).toArray()
    return shiftDetails
}

async function addEmployeeRecord(emp) {
    let db = await getDatabase()
    let employees = db.collection('employees')
    let aggregateResult = await employees.aggregate([
        {
            $project: {
            employeeNum: {
                $toInt: {
                $substr: ["$employeeId", 1, -1]
                }
            }
            }
        },
        {
            $group: {
            _id: null,
            maxEmployeeNum: { $max: "$employeeNum" }
            }
        }
    ]).toArray()
    let maxId = aggregateResult[0].maxEmployeeNum
    emp.employeeId = `E${String(maxId+1).padStart(3,'0')}`
    await employees.insertOne(emp)
}

async function updateEmployee(empDetails) {
    let db = await getDatabase()
    let employees = db.collection('employees')
    let empMongoId = new mongodb.ObjectId(empDetails.employeeId)
    console.log(empDetails)
    await employees.updateOne(
        {
            _id: empMongoId
        }, 
        {
            $set: {
                name: empDetails.employeeName,
                phone: empDetails.employeePhone
            }
        }
    )
    return "OK"
}

async function checkCredentials(username, password) {
    let hashedPassword = crypto.createHash('sha256')
        .update(password)
        .digest('hex')
    let db = await getDatabase()
    let users = db.collection('users')
    let result = await users.findOne({
        user: username,
        password: hashedPassword
    })
    return result != null
}

async function createSession(sessionId, timeout, data) {
    let db = await getDatabase()
    let sessions = db.collection('sessions')
    const expiresAt = new Date(Date.now() + timeout * 1000)
    await sessions.insertOne({
        id: sessionId,
        expiry: expiresAt,
        data: data
    })
}

async function getSessionData(sessionId) {
    let db = await getDatabase()
    let sessions = db.collection('sessions')
    let result = await sessions.findOne({
        id: sessionId
    })
    if (result) {
        return result.data
    }
    return null
}

async function extendSession(sessionId, seconds) {
    let db = await getDatabase()
    let sessions = db.collection('sessions')
    let newExpiry = new Date(Date.now() + seconds*1000)
    let result = await sessions.updateOne({id: sessionId}, {$set: {expiry: newExpiry}})
    return result.modifiedCount === 1
}

async function logEvent(username, url, method) {
    let db = await getDatabase()
    let securityLog = db.collection('security_log')
    let timestamp = new Date(Date.now())
    securityLog.insertOne({
        timestamp,
        username,
        url,
        method
    })
}

async function findAssignment(empId, shiftId) {
    let db = await getDatabase()
    let assignments = db.collection('assignments')
    return await assignments.findOne({ employeeId: empId, shiftId: shiftId })
}

async function addAssignment(empId, shiftId) {
    let db = await getDatabase()
    let assignments = db.collection('assignments')
    await assignments.insertOne({ employeeId: empId, shiftId: shiftId })
}

async function getEmployeeShiftsOnDate(empId, date) {
    let db = await getDatabase()
    let shifts = db.collection('shifts')
    let assignments = db.collection('assignments')
    let employeeAssignments = await assignments.find({ employeeId: empId }).toArray()
    let shiftIds = employeeAssignments.map(a => a.shiftId)
    let shiftsOnDate = await shifts.find({ shiftId: { $in: shiftIds }, date: date }).toArray()
    return shiftsOnDate
}

async function getDailyMaxHours() {
    return 8
}

async function assignShift(empId, shiftId) {
    let employee = await findEmployee(empId)
    if (!employee) {
        return "Employee does not exist"
    }
    let shift = await findShift(shiftId)
    if (!shift) {
        return "Shift does not exist"
    }
    let assignment = await findAssignment(empId, shiftId)
    if (assignment) {
        return "Employee already assigned to shift"
    }
    let maxHours = await getDailyMaxHours()
    let currentShifts = await getEmployeeShiftsOnDate(empId, shift.date)
    function computeShiftDuration(startTime, endTime) {
        const [startHour, startMinute] = startTime.split(":").map(Number);
        const [endHour, endMinute] = endTime.split(":").map(Number);
        const startTotalMinutes = startHour * 60 + startMinute;
        const endTotalMinutes = endHour * 60 + endMinute;
        return (endTotalMinutes - startTotalMinutes) / 60;
    }
    let newShiftLength = computeShiftDuration(shift.startTime, shift.endTime)
    let scheduledHours = 0
    for (let s of currentShifts) {
        scheduledHours += computeShiftDuration(s.startTime, s.endTime)
    }
    let newAllocation = newShiftLength + scheduledHours
    console.log(`employee has ${scheduledHours} hours already, with new shift this will be ${newAllocation}`)
    if (newAllocation > maxHours) {
        return "Hour Violation"
    }
    await addAssignment(empId, shiftId)
    return "Ok"
}

async function getUserSecurityInfo(username) {
    let db = await getDatabase()
    let users = db.collection('users')
    let user = await users.findOne({ user: username })
    if (!user) {
        return null
    }
    return {
        email: user.email || `${username}@example.com`,
        locked: user.locked || false,
        failed2FAAttempts: user.failed2FAAttempts || 0
    }
}

async function incrementFailed2FAAttempts(username) {
    let db = await getDatabase()
    let users = db.collection('users')
    let user = await users.findOne({ user: username })
    let attempts = (user.failed2FAAttempts || 0) + 1
    if (attempts >= 10) {
        await users.updateOne(
            { user: username },
            { $set: { failed2FAAttempts: attempts, locked: true } }
        )
        return true
    } else {
        await users.updateOne(
            { user: username },
            { $set: { failed2FAAttempts: attempts } }
        )
        return false
    }
}

async function resetFailed2FAAttempts(username) {
    let db = await getDatabase()
    let users = db.collection('users')
    await users.updateOne(
        { user: username },
        { $set: { failed2FAAttempts: 0, locked: false } }
    )
}

async function addEmployeeDocument(employeeId, filename, originalName, size) {
    let db = await getDatabase()
    let documents = db.collection('employee_documents')
    let count = await documents.countDocuments({ employeeId: employeeId })
    if (count >= 5) {
        return { success: false, error: "Maximum 5 documents per employee" }
    }
    await documents.insertOne({
        employeeId: employeeId,
        filename: filename,
        originalName: originalName,
        size: size,
        uploadedAt: new Date()
    })
    return { success: true }
}

async function getEmployeeDocuments(employeeId) {
    let db = await getDatabase()
    let documents = db.collection('employee_documents')
    return await documents.find({ employeeId: employeeId }).toArray()
}

async function getDocumentByFilename(filename) {
    let db = await getDatabase()
    let documents = db.collection('employee_documents')
    return await documents.findOne({ filename: filename })
}

async function deleteEmployeeDocument(employeeId, filename) {
    let db = await getDatabase()
    let documents = db.collection('employee_documents')
    await documents.deleteOne({ employeeId: employeeId, filename: filename })
}

module.exports = {
    getAllEmployees, findEmployee, findShift, getEmployeeShifts, addEmployeeRecord,
    disconnectDatabase, updateEmployee, checkCredentials, createSession, getSessionData,
    extendSession, logEvent, findAssignment, addAssignment, getEmployeeShiftsOnDate,
    getDailyMaxHours, assignShift, getUserSecurityInfo, incrementFailed2FAAttempts,
    resetFailed2FAAttempts, addEmployeeDocument, getEmployeeDocuments, getDocumentByFilename,
    deleteEmployeeDocument
}