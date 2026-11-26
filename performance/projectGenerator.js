
import { randomBytes } from "node:crypto";

import {
    BASE_URL,
    jsonOptions,
    readJSON,
    oneProject,
    deleteProject
} from "../test/testHelpers.js";

// Generate randomized project data.
export function generateRandomProject() {
    return {
        title: `Project-${randomBytes(8).toString("hex")}`,
        description: `Description-${randomBytes(32).toString("hex")}`
    };
}

// Create a randomly generated project through the API.
export async function createRandomProject() {
    const project = generateRandomProject();

    const response = await fetch(
        `${BASE_URL}/projects`,
        jsonOptions("POST", project)
    );

    if (response.status !== 201) {
        throw new Error(
            `Project creation failed: ${response.status}`
        );
    }

    const created = oneProject(await readJSON(response));

    if (created?.id == null) {
        throw new Error("Created project has no ID.");
    }

    return {
        id: created.id,
        ...project
    };
}

// Populate the API with a specified number of projects.
export async function populateProjects(count, projects = []) {
    for (let i = 0; i < count; i++) {
        const project = await createRandomProject();
        projects.push(project);
    }

    return projects;
}

// Remove only the projects created during the experiment.
export async function cleanupProjects(projects) {
    for (const project of projects) {
        const response = await deleteProject(project.id);

        await response.text();

        if (![200, 404].includes(response.status)) {
            throw new Error(
                `Cleanup failed for project ${project.id}`
            );
        }
    }
}
