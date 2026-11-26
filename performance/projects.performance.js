
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { randomInt } from "node:crypto";

import {
    BASE_URL,
    jsonOptions,
    oneProject,
    getProject,
    deleteProject
} from "../test/testHelpers.js";

import {
    generateRandomProject,
    createRandomProject,
    populateProjects,
    cleanupProjects
} from "./projectGenerator.js";

import {
    measureOperation,
    measureWorkload,
    average,
    writeResultsCSV
} from "./performanceHelpers.js";

const OBJECT_COUNTS = [
    1,
    10,
    50,
    100,
    250,
    500,
    1000,
    2000,
    5000,
    10000
];
const REPETITIONS = 30;
const WARMUP_REPETITIONS = 5;
const MIN_RESOURCE_DURATION_MS = 2000;
const OPERATIONS = ["create", "modify", "delete"];

// Retrieve all existing projects.
async function getProjects() {
    const response = await fetch(`${BASE_URL}/projects`);

    assert.equal(response.status, 200);

    const data = await response.json();
    return data.projects;
}

// Measure a complete HTTP request and response.
async function timedRequest(url, options) {
    return measureOperation(async () => {
        const response = await fetch(url, options);

        return {
            status: response.status,
            body: await response.text()
        };
    });
}

// Measure project creation.
async function testCreate(projects) {
    const body = generateRandomProject();

    const measurement = await timedRequest(
        `${BASE_URL}/projects`,
        jsonOptions("POST", body)
    );

    assert.equal(measurement.result.status, 201);

    const created = oneProject(
        JSON.parse(measurement.result.body)
    );

    assert.ok(created.id);
    projects.push(created);

    assert.equal(created.title, body.title);
    assert.equal(created.description, body.description);

    // Restore the original workload.
    const deletion = await deleteProject(created.id);

    await deletion.text();
    assert.equal(deletion.status, 200);

    projects.pop();

    return measurement.transactionTimeMs;
}

// Measure project modification.
async function testModify(projects) {
    const index = randomInt(projects.length);
    const project = projects[index];
    const body = generateRandomProject();

    const measurement = await timedRequest(
        `${BASE_URL}/projects/${project.id}`,
        jsonOptions("POST", body)
    );

    assert.equal(measurement.result.status, 200);

    // Verify the modification outside the timed transaction.
    const updated = await getProject(project.id);

    assert.equal(updated.title, body.title);
    assert.equal(updated.description, body.description);

    projects[index] = {
        id: project.id,
        ...body
    };

    return measurement.transactionTimeMs;
}

// Measure project deletion.
async function testDelete(projects) {
    const index = randomInt(projects.length);
    const project = projects[index];

    const measurement = await timedRequest(
        `${BASE_URL}/projects/${project.id}`,
        { method: "DELETE" }
    );

    assert.equal(measurement.result.status, 200);

    projects.splice(index, 1);

    // Verify that the deleted project no longer exists.
    const check = await fetch(
        `${BASE_URL}/projects/${project.id}`
    );

    await check.text();
    assert.equal(check.status, 404);

    // Restore the original workload.
    const replacement = await createRandomProject();
    projects.push(replacement);

    return measurement.transactionTimeMs;
}

const operationFunctions = {
    create: testCreate,
    modify: testModify,
    delete: testDelete
};

// Execute one experiment.
async function runExperiment(count, operation) {
    const initialProjects = await getProjects();
    const projects = [];
    const transactionTimes = [];

    const experimentStart = performance.now();

    let workload;
    let resourceRepetitions = 0;

    try {
        // Establish the workload.
        await populateProjects(count, projects);

        const currentProjects = await getProjects();

        assert.equal(
            currentProjects.length,
            initialProjects.length + count
        );

        
        // Warm up the API before recording measurements.
        for (let i = 0; i < WARMUP_REPETITIONS; i++) {
            await operationFunctions[operation](projects);
            assert.equal(projects.length, count);
        }

        // Collect 30 transaction time measurements.
        for (let i = 0; i < REPETITIONS; i++) {
            const transactionTime =
                await operationFunctions[operation](projects);

            transactionTimes.push(transactionTime);

            assert.equal(projects.length, count);
        }

        // Measure resource usage over a longer workload.
        workload = await measureWorkload(async () => {
            const resourceStart = performance.now();

            do {
                await operationFunctions[operation](projects);

                resourceRepetitions++;

                assert.equal(projects.length, count);

            } while (
                performance.now() - resourceStart <
                MIN_RESOURCE_DURATION_MS
            );
        });

    } finally {
        // Remove temporary projects.
        await cleanupProjects(projects);
    }

    const totalExperimentTimeMs =
        performance.now() - experimentStart;

    // Verify restoration of the initial state.
    const finalProjects = await getProjects();

    const getIds = items =>
        items.map(item => String(item.id)).sort();

    assert.deepEqual(
        getIds(finalProjects),
        getIds(initialProjects)
    );

    return {
        objectType: "projects",
        operation,
        generatedObjects: count,
        existingObjects: initialProjects.length + count,
        repetitions: REPETITIONS,
        warmupRepetitions: WARMUP_REPETITIONS,
        resourceRepetitions,
        averageTransactionTimeMs: average(transactionTimes),
        minimumTransactionTimeMs: Math.min(...transactionTimes),
        maximumTransactionTimeMs: Math.max(...transactionTimes),
        cpuUsagePercent: workload.cpuUsagePercent,
        freeMemoryBeforeMB: workload.freeMemoryBeforeMB,
        freeMemoryAfterMB: workload.freeMemoryAfterMB,
        workloadDurationMs: workload.durationMs,
        totalExperimentTimeMs
    };
}

// Run all experiments.
async function main() {
    const results = [];

    console.log("Starting Project performance tests.");

    for (const count of OBJECT_COUNTS) {
        for (const operation of OPERATIONS) {
            console.log(
                `\nTesting ${operation} with ${count} generated projects...`
            );

            const result = await runExperiment(
                count,
                operation
            );

            results.push(result);

            console.log(
                `Average transaction time: ${
                    result.averageTransactionTimeMs.toFixed(3)
                } ms`
            );

            console.log(
                `CPU usage: ${
                    result.cpuUsagePercent?.toFixed(2) ?? "N/A"
                }%`
            );

            console.log(
                `Free memory: ${
                    result.freeMemoryAfterMB.toFixed(2)
                } MB`
            );

            console.log("Experiment passed.");
        }
    }

    await writeResultsCSV(
        "results/projects/projects-full.csv",
        results
    );

    console.log("\nAll Project performance tests passed.");
}

main().catch(error => {
    console.error("Performance test failed:", error);
    process.exitCode = 1;
});
