function bootFail() {
	const el = document.getElementById("boot");
	if (el)
		el.textContent =
			"RecallOS couldn’t start. Check your connection and retry.";
}
window.addEventListener("error", bootFail, true);
setTimeout(bootFail, 10000);
