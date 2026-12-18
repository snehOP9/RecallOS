import { Worker, parentPort, workerData } from "node:worker_threads";
import { parse, type Chunk } from "./core.ts";
if (parentPort) {
	const port = parentPort;
	try {
		port.postMessage(
			await parse(workerData.title, Buffer.from(workerData.bytes)),
		);
	} catch {
		port.postMessage(null);
	}
}
let running = 0;
export async function parseFile(title: string, bytes: Buffer) {
	if (running >= 2) throw Error("Busy");
	running++;
	try {
		const worker = new Worker(new URL(import.meta.url), {
			workerData: { title, bytes },
			resourceLimits: { maxOldGenerationSizeMb: 256 },
			stdout: true,
			stderr: true,
		});
		let timer: NodeJS.Timeout | undefined;
		try {
			return await new Promise<Chunk[]>((resolve, reject) => {
				timer = setTimeout(() => reject(Error("Timeout")), 30000);
				worker.once("error", reject);
				worker.once("exit", () => reject(Error("No response")));
				worker.once("message", (chunks) =>
					chunks ? resolve(chunks) : reject(Error("Invalid file")),
				);
			});
		} finally {
			clearTimeout(timer);
			await worker.terminate();
		}
	} finally {
		running--;
	}
}
