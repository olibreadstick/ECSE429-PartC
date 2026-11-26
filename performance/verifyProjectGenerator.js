
import assert from "node:assert/strict";

import {
    BASE_URL
} from "../test/testHelpers.js";

import {
    populateProjects,
    cleanupProjects
} from "./projectGenerator.js";

async function getProjects() {
    const response = await fetch(`${BASE_URL}/projects`);

    assert.equal(response.status, 200);

    const data = await response.json();

    return data.projects;
}

const initialProjects = await getProjects();
const createdProjects = [];

console.log("Initial project count:", initialProjects.length);

try {
    await populateProjects(10, createdProjects);

    console.log("\nGenerated projects:");

    console.table(createdProjects);

    const currentProjects = await getProjects();

    console.log("Projects created:", createdProjects.length);
    console.log("Current project count:", currentProjects.length);

    assert.equal(createdProjects.length, 10);

    assert.equal(
        currentProjects.length,
        initialProjects.length + 10
    );

    for (const project of createdProjects) {
        const stored = currentProjects.find(
            item => String(item.id) === String(project.id)
        );

        assert.ok(stored);
        assert.equal(stored.title, project.title);
        assert.equal(stored.description, project.description);
    }

    console.log("Project creation verified.");

} finally {
    await cleanupProjects(createdProjects);
}

const finalProjects = await getProjects();

console.log("Final project count:", finalProjects.length);

const getIds = projects =>
    projects.map(project => String(project.id)).sort();

assert.deepEqual(
    getIds(finalProjects),
    getIds(initialProjects)
);

console.log("Cleanup verified.");
console.log("Project generator verified successfully.");
