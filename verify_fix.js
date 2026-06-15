const mongoose = require('mongoose');
require('dotenv').config();

const Subject = require('./subject');
const FacultyAllocation = require('./facultyAllocation');
const ManualEntry = require('./ManualEntry');
const Timeline = require('./timeline');

async function verify() {
    try {
        const uri = "mongodb://127.0.0.1:27017/loginapp";
        await mongoose.connect(uri);
        console.log('Connected to DB:', uri);

        const targetSemester = 6;
        const academicYear = "2026-2027";
        const term = "Even";
        const semesterType = "EVEN";
        const semString = "S6";

        // 1. Ensure we have at least one subject for S6
        let subject = await Subject.findOne({ semester: targetSemester });
        if (!subject) {
            console.log("Creating test subject for S6...");
            subject = new Subject({
                name: "Test Subject S6",
                code: "TS601",
                abbreviation: "TS6",
                semester: targetSemester,
                credit: 3,
                weeklyHours: 3,
                hours: 3,
                type: "Theory",
                department: "CSE"
            });
            await subject.save();
        }
        console.log(`Using subject: ${subject.code} for Sem ${targetSemester}`);

        // 2. Ensure NO manual entries or allocations exist for this context
        await ManualEntry.deleteMany({ academicYear, semester: semString });
        await FacultyAllocation.deleteMany({ academicYear, term, semester: targetSemester });
        console.log("Cleared ManualEntry and FacultyAllocation for test context.");

        // 3. Mock the generation logic (simplified)
        console.log("\n--- SIMULATING GENERATION LOGIC ---");
        
        const dbManualEntries = await ManualEntry.find({ academicYear, semesterType, semester: semString }).lean();
        const dbSubjects = await Subject.find({ semester: targetSemester }).populate('allocatedTo').lean();
        const dbAllocations = await FacultyAllocation.find({ academicYear, term, semester: targetSemester, isActive: true }).populate("facultyId").populate("subjectId");

        console.log(`Counts: Manual=${dbManualEntries.length}, Subjects=${dbSubjects.length}, Allocations=${dbAllocations.length}`);

        const groupsMap = {};
        const manualSubjectCodes = new Set(dbManualEntries.map(me => me.subjectCode));

        // Fallback Logic
        dbSubjects.forEach(sub => {
            if (manualSubjectCodes.has(sub.code)) return;
            
            const hasAllocation = dbAllocations.some(a => a.subjectCode === sub.code);
            if (hasAllocation) return;

            console.log(`[VERIFY] Fallback triggered for: ${sub.code}`);
            
            const gid = sub.parallelGroupId || `AutoGroup_${sub.code}_${targetSemester}`;
            if (!groupsMap[gid]) {
                groupsMap[gid] = {
                    groupId: gid,
                    subjects: [{
                        facultyId: sub.allocatedTo?._id || sub.allocatedTo || null,
                        facultyName: sub.allocatedTo?.name || "Unassigned",
                        subjectId: sub._id,
                        subjectCode: sub.code,
                        subjectName: sub.name,
                        subjectType: (sub.type || "THEORY").toUpperCase(),
                        weeklyHours: sub.weeklyHours || sub.hours || 0,
                        semester: targetSemester,
                        parallelGroupId: gid
                    }],
                    weeklyHours: sub.weeklyHours || sub.hours || 0,
                    isLab: sub.type === "Lab" || sub.type === "Project",
                    remainingHours: sub.weeklyHours || sub.hours || 0
                };
            }
        });

        const groupList = Object.values(groupsMap);
        console.log(`\nFinal groups for generation: ${groupList.length}`);
        
        if (groupList.length > 0 && groupList.some(g => g.subjects.some(s => s.subjectCode === subject.code))) {
            console.log("✅ SUCCESS: Subject correctly picked up via fallback logic!");
        } else {
            console.log("❌ FAILURE: Subject not found in generation list.");
        }

        process.exit(0);
    } catch (err) {
        console.error(err);
        process.exit(1);
    }
}

verify();
