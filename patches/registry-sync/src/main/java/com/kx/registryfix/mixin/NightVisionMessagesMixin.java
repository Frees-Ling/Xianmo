package com.kx.registryfix.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Coerce;
import org.spongepowered.asm.mixin.injection.Redirect;

@Mixin(targets = "com.bazhou.event.RingTickHandler", remap = false)
public abstract class NightVisionMessagesMixin {
    @Redirect(method = "nightVision", at = @At(value = "INVOKE",
        target = "Lnet/minecraft/server/level/ServerPlayer;m_5661_(Lnet/minecraft/network/chat/Component;Z)V"),
        remap = false, require = 3, expect = 3)
    private static void kx$routeNightVisionMessage(@Coerce Object player, @Coerce Object component, boolean overlay) {
        // Intentionally silent: these are diagnostics, not gameplay notifications.
        // Only the send call is removed; the original effect/data code still runs.
    }
}
