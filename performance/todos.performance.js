
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { randomInt } from "node:crypto";

import { BASE_URL, jsonOptions, oneTodo, getTodo } from "../test/testHelpers.js";

import {
    generateRandomTodo,
    createRandomTodo,
    populateTodos,
    cleanupTodos,
    deleteTodo
} from "./todoGenerator.js";

import { measureOperation, measureWorkload, average, writeResultsCSV } from "./performanceHelpers.js";

// Same parameters as the projects experiment.
const OBJECT_COUNTS = [1, 10, 50, 100, 250, 500, 1000, 2000, 5000, 10000];
const REPETITIONS = 30;
const WARMUP_REPETITIONS = 5;
const MIN_RESOURCE_DURATION_MS = 2000;
const OPERATIONS = ["create", "modify", "delete"];

async function getTodos() {
    const response = await fetch(`${BASE_URL}/todos`);

    assert.equal(response.status, 200);

    const { todos } = await response.json();
    return todos;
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

// The API returns doneStatus as a string ("true"/"false").
function assertTodoMatches(actual, expected) {
    assert.equal(actual.title, expected.title);
    assert.equal(actual.description, expected.description);
    assert.equal(String(actual.doneStatus), String(expected.doneStatus));
}

async function testCreate(todos) {
    const body = generateRandomTodo();

    const measurement = await timedRequest(
        `${BASE_URL}/todos`,
        jsonOptions("POST", body)
    );

    assert.equal(measurement.result.status, 201);

    const created = oneTodo(JSON.parse(measurement.result.body));

    assert.ok(created.id);
    todos.push(created);

    assertTodoMatches(created, body);

    // Restore the original workload.
    const deletion = await deleteTodo(created.id);

    await deletion.text();
    assert.equal(deletion.status, 200);

    todos.pop();

    return measurement.transactionTimeMs;
}

async function testModify(todos) {
    const index = randomInt(todos.length);
    const todo = todos[index];
    const body = generateRandomTodo();

    const measurement = await timedRequest(
        `${BASE_URL}/todos/${todo.id}`,
        jsonOptions("POST", body)
    );

    assert.equal(measurement.result.status, 200);

    // Verify the modification outside the timed transaction.
    const updated = await getTodo(todo.id);

    assertTodoMatches(updated, body);

    todos[index] = {
        id: todo.id,
        ...body
    };

    return measurement.transactionTimeMs;
}

async function testDelete(todos) {
    const index = randomInt(todos.length);
    const todo = todos[index];

    const measurement = await timedRequest(
        `${BASE_URL}/todos/${todo.id}`,
        { method: "DELETE" }
    );

    assert.equal(measurement.result.status, 200);

    todos.splice(index, 1);

    // Verify that the deleted todo no longer exists.
    const check = await fetch(`${BASE_URL}/todos/${todo.id}`);

    await check.text();
    assert.equal(check.status, 404);

    // Restore the original workload.
    const replacement = await createRandomTodo();
    todos.push(replacement);

    return measurement.transactionTimeMs;
}

const operationFunctions = {
    create: testCreate,
    modify: testModify,
    delete: testDelete
};

async function runExperiment(count, operation) {
    const initialTodos = await getTodos();
    const todos = [];
    const transactionTimes = [];
    const runOperation = operationFunctions[operation];

    const experimentStart = performance.now();

    let workload;
    let resourceRepetitions = 0;

    try {
        await populateTodos(count, todos);

        const currentTodos = await getTodos();

        assert.equal(currentTodos.length, initialTodos.length + count);

        // Warm up the API before recording measurements.
        for (let i = 0; i < WARMUP_REPETITIONS; i++) {
            await runOperation(todos);
            assert.equal(todos.length, count);
        }

        // Collect 30 transaction time measurements.
        for (let i = 0; i < REPETITIONS; i++) {
            transactionTimes.push(await runOperation(todos));

            assert.equal(todos.length, count);
        }

        // Measure resource usage over a longer workload.
        workload = await measureWorkload(async () => {
            const resourceStart = performance.now();

            do {
                await runOperation(todos);

                resourceRepetitions++;
                assert.equal(todos.length, count);
            } while (performance.now() - resourceStart < MIN_RESOURCE_DURATION_MS);
        });

    } finally {
        await cleanupTodos(todos);
    }

    const totalExperimentTimeMs = performance.now() - experimentStart;

    // Verify restoration of the initial state.
    const finalTodos = await getTodos();

    const getIds = items => items.map(item => String(item.id)).sort();
    assert.deepEqual(getIds(finalTodos), getIds(initialTodos));

    return {
        objectType: "todos",
        operation,
        generatedObjects: count,
        existingObjects: initialTodos.length + count,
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

async function main() {
    const results = [];

    console.log("Starting Todo performance tests.");

    for (const count of OBJECT_COUNTS) {
        for (const operation of OPERATIONS) {
            console.log(`\nTesting ${operation} with ${count} generated todos...`);

            const result = await runExperiment(count, operation);

            results.push(result);

            console.log(`Average transaction time: ${result.averageTransactionTimeMs.toFixed(3)} ms`);
            console.log(`CPU usage: ${result.cpuUsagePercent?.toFixed(2) ?? "N/A"}%`);
            console.log(`Free memory: ${result.freeMemoryAfterMB.toFixed(2)} MB`);
            console.log("Experiment passed.");
        }
    }

    await writeResultsCSV("results/todos/todos-full.csv", results);

    console.log("\nAll Todo performance tests passed.");
}

main().catch(error => {
    console.error("Performance test failed:", error);
    process.exitCode = 1;
});
