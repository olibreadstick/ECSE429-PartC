
import os from "node:os";
import { performance } from "node:perf_hooks";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

// Measure individual API transaction time.
export async function measureOperation(operation) {
    const start = performance.now();
    const result = await operation();

    return {
        result,
        transactionTimeMs: performance.now() - start
    };
}

// Capture cumulative system CPU activity.
function getCpuSnapshot() {
    let idle = 0;
    let total = 0;

    for (const cpu of os.cpus()) {
        idle += cpu.times.idle;

        for (const time of Object.values(cpu.times)) {
            total += time;
        }
    }

    return { idle, total };
}

// Calculate CPU utilization between two snapshots.
function calculateCpuUsage(start, end) {
    const idleDifference = end.idle - start.idle;
    const totalDifference = end.total - start.total;

    if (totalDifference <= 0) {
        return null;
    }

    return 100 * (1 - idleDifference / totalDifference);
}

// Measure system free memory in MB.
export function getFreeMemoryMB() {
    return os.freemem() / 1_000_000;
}

// Measure resource consumption during a workload.
export async function measureWorkload(workload) {
    const memoryBeforeMB = getFreeMemoryMB();
    const cpuBefore = getCpuSnapshot();
    const start = performance.now();

    const result = await workload();

    const durationMs = performance.now() - start;
    const cpuAfter = getCpuSnapshot();
    const memoryAfterMB = getFreeMemoryMB();

    return {
        result,
        durationMs,
        cpuUsagePercent: calculateCpuUsage(
            cpuBefore,
            cpuAfter
        ),
        freeMemoryBeforeMB: memoryBeforeMB,
        freeMemoryAfterMB: memoryAfterMB
    };
}

// Calculate the average of valid measurements.
export function average(values) {
    const validValues = values.filter(Number.isFinite);

    if (validValues.length === 0) {
        return null;
    }

    return validValues.reduce(
        (sum, value) => sum + value, 0
    ) / validValues.length;
}

// Export experimental results to CSV.
export async function writeResultsCSV(filePath, rows) {
    if (rows.length === 0) {
        throw new Error("No experimental results to export.");
    }

    const headers = Object.keys(rows[0]);

    const escapeValue = value =>
        `"${String(value ?? "").replaceAll('"', '""')}"`;

    const lines = [
        headers.join(","),
        ...rows.map(row =>
            headers.map(key => escapeValue(row[key])).join(",")
        )
    ];

    await mkdir(dirname(filePath), { recursive: true });

    await writeFile(
        filePath,
        lines.join("\n") + "\n",
        "utf8"
    );

    console.log(`Results saved to ${filePath}`);
}
