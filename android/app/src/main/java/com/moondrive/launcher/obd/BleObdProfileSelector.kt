package com.moondrive.launcher.obd

import java.util.Locale

/**
 * Pure Kotlin helper for OBD-II Bluetooth LE device heuristics and UART GATT profile selection.
 * Kept Android-free so JVM unit tests can verify every vendor UUID and characteristic layout.
 */
object BleObdProfileSelector {
    data class BleCharDescriptor(
        val uuid: String,
        val instanceId: Int = 0,
        val hasNotify: Boolean = false,
        val hasIndicate: Boolean = false,
        val hasWrite: Boolean = false,
        val hasWriteNoResponse: Boolean = false,
    ) {
        val isRxCandidate: Boolean
            get() = hasNotify || hasIndicate

        val isTxCandidate: Boolean
            get() = hasWrite || hasWriteNoResponse
    }

    data class BleServiceDescriptor(
        val uuid: String,
        val instanceId: Int = 0,
        val characteristics: List<BleCharDescriptor>,
    )

    data class BleUartSelection(
        val serviceUuid: String,
        val rxServiceUuid: String,
        val rxCharUuid: String,
        val rxInstanceId: Int,
        val useIndicate: Boolean,
        val txServiceUuid: String,
        val txCharUuid: String,
        val txInstanceId: Int,
        val preferWriteNoResponse: Boolean,
        val strategy: String,
    )

    /**
     * Ordered by commonality across ELM327 BLE 4.0 / 5.0 dongles (Vgate, Viecar, Konnwei,
     * Carista, LELink, HM-10/JDY-xx, Nordic UART, Microchip/ISSC).
     */
    val KNOWN_OBD_SERVICE_UUIDS: List<String> = listOf(
        "0000fff0-0000-1000-8000-00805f9b34fb",
        "0000ffe0-0000-1000-8000-00805f9b34fb",
        "000018f0-0000-1000-8000-00805f9b34fb",
        "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
        "6e400001-b5a3-f393-e0a9-e50e24dcca9e",
        "0000ae30-0000-1000-8000-00805f9b34fb",
        "49535343-fe7d-4ae5-8fa9-9fafd205e455",
        "0000fef0-0000-1000-8000-00805f9b34fb",
        "0000bef0-0000-1000-8000-00805f9b34fb",
    )

    private val KNOWN_OBD_SERVICE_SET: Set<String> = KNOWN_OBD_SERVICE_UUIDS.toSet()

    private val STANDARD_IGNORED_SERVICES: Set<String> = setOf(
        "00001800-0000-1000-8000-00805f9b34fb", // Generic Access
        "00001801-0000-1000-8000-00805f9b34fb", // Generic Attribute
        "0000180a-0000-1000-8000-00805f9b34fb", // Device Information
        "0000180f-0000-1000-8000-00805f9b34fb", // Battery Service
    )

    private val OBD_NAME_TOKENS = listOf(
        "obd",
        "elm",
        "vgate",
        "icar",
        "vlink",
        "v-link",
        "konnwei",
        "kw90",
        "carista",
        "viecar",
        "lelink",
        "bafx",
        "veepeak",
        "ancel",
        "mucar",
        "thinkcar",
        "topdon",
        "foxwell",
        "autel",
        "bluedriver",
        "nexas",
        "ios-vlink",
        "cc254",
        "jdy",
        "dx-bt",
        "ble-spp",
    )

    fun normalizeUuid(raw: String?): String {
        val clean = raw?.trim()?.lowercase(Locale.ROOT).orEmpty()
        if (clean.isEmpty()) return ""
        if (clean.length == 4 && clean.all { it in '0'..'9' || it in 'a'..'f' }) {
            return "0000$clean-0000-1000-8000-00805f9b34fb"
        }
        return clean
    }

    fun isObdBleLikely(name: String?, advertisedServiceUuids: Collection<String> = emptyList()): Boolean {
        val hasKnownUuid = advertisedServiceUuids.any { normalizeUuid(it) in KNOWN_OBD_SERVICE_SET }
        if (hasKnownUuid) return true
        val lowerName = name?.trim()?.lowercase(Locale.ROOT).orEmpty()
        if (lowerName.isEmpty()) return false
        return OBD_NAME_TOKENS.any { lowerName.contains(it) }
    }

    fun selectUartProfile(services: List<BleServiceDescriptor>): BleUartSelection? {
        if (services.isEmpty()) return null

        // 1. Prioritized known OBD-II / BLE UART services with both RX and TX
        for (targetUuid in KNOWN_OBD_SERVICE_UUIDS) {
            for (svc in services) {
                if (normalizeUuid(svc.uuid) == targetUuid) {
                    pickWithinService(svc, "known-service")?.let { return it }
                }
            }
        }

        // 2. Any non-standard service containing both RX and TX characteristics
        for (svc in services) {
            if (normalizeUuid(svc.uuid) in STANDARD_IGNORED_SERVICES) continue
            pickWithinService(svc, "custom-service-fallback")?.let { return it }
        }

        // 3. Cross-service pair among non-standard services (some dongles split RX and TX across services)
        val nonStandard = services.filter { normalizeUuid(it.uuid) !in STANDARD_IGNORED_SERVICES }
        pickCrossService(nonStandard, "cross-service-fallback")?.let { return it }

        // 4. Last resort across all discovered services
        for (svc in services) {
            pickWithinService(svc, "any-service-fallback")?.let { return it }
        }
        return pickCrossService(services, "any-cross-service-fallback")
    }

    private fun pickWithinService(svc: BleServiceDescriptor, strategy: String): BleUartSelection? {
        val rxChar = pickPreferredRx(svc.characteristics) ?: return null
        val txChar = pickPreferredTx(svc.characteristics, rxChar) ?: return null
        return BleUartSelection(
            serviceUuid = svc.uuid,
            rxServiceUuid = svc.uuid,
            rxCharUuid = rxChar.uuid,
            rxInstanceId = rxChar.instanceId,
            useIndicate = !rxChar.hasNotify && rxChar.hasIndicate,
            txServiceUuid = svc.uuid,
            txCharUuid = txChar.uuid,
            txInstanceId = txChar.instanceId,
            preferWriteNoResponse = txChar.hasWriteNoResponse,
            strategy = strategy,
        )
    }

    private fun pickCrossService(services: List<BleServiceDescriptor>, strategy: String): BleUartSelection? {
        var rxPair: Pair<BleServiceDescriptor, BleCharDescriptor>? = null
        var txPair: Pair<BleServiceDescriptor, BleCharDescriptor>? = null
        for (svc in services) {
            if (rxPair == null) {
                pickPreferredRx(svc.characteristics)?.let { rxPair = svc to it }
            }
            if (txPair == null) {
                pickPreferredTx(svc.characteristics, null)?.let { txPair = svc to it }
            }
            if (rxPair != null && txPair != null) break
        }
        val (rxSvc, rxChar) = rxPair ?: return null
        val (txSvc, txChar) = txPair ?: return null
        return BleUartSelection(
            serviceUuid = txSvc.uuid,
            rxServiceUuid = rxSvc.uuid,
            rxCharUuid = rxChar.uuid,
            rxInstanceId = rxChar.instanceId,
            useIndicate = !rxChar.hasNotify && rxChar.hasIndicate,
            txServiceUuid = txSvc.uuid,
            txCharUuid = txChar.uuid,
            txInstanceId = txChar.instanceId,
            preferWriteNoResponse = txChar.hasWriteNoResponse,
            strategy = strategy,
        )
    }

    private fun pickPreferredRx(chars: List<BleCharDescriptor>): BleCharDescriptor? {
        val rxCandidates = chars.filter { it.isRxCandidate }
        if (rxCandidates.isEmpty()) return null
        // Prefer pure/notify characteristics first, then indicate-only
        return rxCandidates.firstOrNull { it.hasNotify } ?: rxCandidates.first()
    }

    private fun pickPreferredTx(
        chars: List<BleCharDescriptor>,
        chosenRx: BleCharDescriptor?,
    ): BleCharDescriptor? {
        val txCandidates = chars.filter { it.isTxCandidate }
        if (txCandidates.isEmpty()) return null
        // Prefer a dedicated TX characteristic when distinct RX and TX exist (e.g., FFF1/FFF2, 2AF0/2AF1, NUS)
        val distinct = if (chosenRx != null) {
            txCandidates.filter {
                !(it.uuid.equals(chosenRx.uuid, ignoreCase = true) && it.instanceId == chosenRx.instanceId)
            }
        } else {
            txCandidates
        }
        val pool = if (distinct.isNotEmpty()) distinct else txCandidates
        return pool.firstOrNull { it.hasWriteNoResponse } ?: pool.first()
    }
}
