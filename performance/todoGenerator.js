
import { randomBytes, randomInt } from "node:crypto";
import { BASE_URL, jsonOptions, readJSON, oneTodo } from "../test/testHelpers.js";

export function generateRandomTodo() {
    return {
        title: `Todo-${randomBytes(8).toString("hex")}`,
        doneStatus: randomInt(2) === 1,
        description: `Description-${randomBytes(32).toString("hex")}`
    };
}

export async function deleteTodo(id) {
    return fetch(`${BASE_URL}/todos/${id}`, { method: "DELETE" });
}

export async function createRandomTodo() {
    const todo = generateRandomTodo();
    const res = await fetch(`${BASE_URL}/todos`, jsonOptions("POST", todo));

    if (res.status !== 201) {
        throw new Error(`Todo creation failed: ${res.status}`);
    }

    const created = oneTodo(await readJSON(res));

    if (created?.id == null) {
        throw new Error("Created todo has no ID.");
    }

    return { id: created.id, ...todo };
}

export async function populateTodos(count, todos = []) {
    for (let i = 0; i < count; i++) {
        todos.push(await createRandomTodo());
    }
    return todos;
}

// Only remove todos that were created for the experiment
export async function cleanupTodos(todos) {
    for (const todo of todos) {
        const res = await deleteTodo(todo.id);
        await res.text();

        if (res.status !== 200 && res.status !== 404) {
            throw new Error(`Cleanup failed for todo ${todo.id}`);
        }
    }
}
