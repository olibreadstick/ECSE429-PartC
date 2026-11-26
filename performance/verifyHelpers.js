
import {
    measureOperation,
    measureWorkload,
    getFreeMemoryMB
} from "./performanceHelpers.js";

const transaction = await measureOperation(async () => {
    const response = await fetch(
        "http://localhost:4567/projects"
    );

    if (!response.ok) {
        throw new Error(`API returned ${response.status}`);
    }

    return response.json();
});

console.log(
    "Transaction time (ms):",
    transaction.transactionTimeMs.toFixed(3)
);

const workload = await measureWorkload(async () => {
    await new Promise(resolve => setTimeout(resolve, 1000));
});

console.log(
    "CPU usage (%):",
    workload.cpuUsagePercent?.toFixed(2)
);

console.log(
    "Free memory (MB):",
    getFreeMemoryMB().toFixed(2)
);

console.log(
    "Workload duration (ms):",
    workload.durationMs.toFixed(2)
);

console.log("Performance utilities verified successfully.");
