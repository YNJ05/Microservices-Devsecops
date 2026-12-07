#!/usr/bin/env python3
"""List Azure VM sizes that fit the demo and the selected subscription quotas."""

import argparse
import json
import re
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

REGIONS = ("francecentral", "westeurope", "northeurope", "germanywestcentral", "swedencentral")


def az(*args):
    result = subprocess.run(
        ["az", *args, "--output", "json", "--only-show-errors"],
        capture_output=True,
        text=True,
        check=True,
        timeout=90,
    )
    return json.loads(result.stdout)


def candidates(region):
    usage = az("vm", "list-usage", "--location", region)
    free = {
        item["name"]["value"].lower(): int(item["limit"]) - int(item["currentValue"])
        for item in usage
    }
    if "cores" not in free:
        raise ValueError("Azure did not return the regional vCPU quota")
    if free["cores"] < 2 or free.get("virtualmachines", 1) < 1:
        return free["cores"], []

    sizes = az("vm", "list-skus", "--location", region, "--resource-type", "virtualMachines", "--all")
    matches = []
    for size in sizes:
        if any(restriction["type"].lower() == "location" for restriction in size.get("restrictions", [])):
            continue

        capabilities = {item["name"]: item["value"] for item in size.get("capabilities", [])}
        if capabilities.get("CpuArchitectureType", "").lower() != "x64":
            continue
        generations = {value.strip().upper() for value in capabilities.get("HyperVGenerations", "").split(",")}
        if "V2" not in generations:
            continue

        cpu = int(capabilities.get("vCPUs", 0))
        ram = float(capabilities.get("MemoryGB", 0))
        if cpu not in (2, 4) or not 8 <= ram <= 32 or float(capabilities.get("GPUs", 0)):
            continue

        family = size["family"]
        family_free = free.get(family.lower(), 0)
        if cpu <= min(free["cores"], family_free):
            matches.append((size["name"], cpu, ram, family_free))

    matches.sort(key=lambda vm: (vm[1] != 4, vm[2] != 16, vm[2], vm[0]))
    return free["cores"], matches


def report(region):
    try:
        regional_free, matches = candidates(region)
    except subprocess.CalledProcessError as error:
        detail = (error.stderr or "").strip().splitlines()
        reason = detail[0] if detail else "Vérifie ta connexion."
        reason = re.sub(r"[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}", "[identifiant masqué]", reason)
        return f"{region}: échec Azure CLI. {reason}", False
    except (KeyError, ValueError, OSError, subprocess.TimeoutExpired) as error:
        return f"{region}: contrôle incomplet ({error}).", False

    heading = f"{region} ({regional_free} vCPU régionaux libres)"
    if not matches:
        return f"{heading}: aucune candidate répond aux critères du lab.", True

    lines = [heading, f"{'SKU':<26} {'vCPU':>4} {'Gio':>5} {'vCPU famille libres':>20}"]
    for sku, cpu, ram, family_free in matches:
        lines.append(f"{sku:<26} {cpu:>4} {ram:>5g} {family_free:>20}")
    return "\n".join(lines), True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("regions", nargs="*", default=REGIONS, help="Azure regions to check")
    args = parser.parse_args()

    if shutil.which("az") is None:
        print("Lance ce script depuis Azure Cloud Shell ou installe Azure CLI.", file=sys.stderr)
        return 1
    if subprocess.run(["az", "account", "show", "--output", "none"], check=False).returncode != 0:
        print("Sélectionne l’abonnement du projet dans Azure CLI.", file=sys.stderr)
        return 1

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(report, args.regions))
    for summary, _ in results:
        print(summary, end="\n\n")
    return 0 if all(ok for _, ok in results) else 1


if __name__ == "__main__":
    sys.exit(main())
