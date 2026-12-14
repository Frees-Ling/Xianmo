package com.kx.registryfix.mixin;

import com.kx.registryfix.bootstrap.VoidTransferBootstrap;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Installs runtime spells before ModItems enumerates them into item registrations. */
@Mixin(targets = "com.xiaoxiang.cultivation.registry.ModItems", remap = false)
public abstract class ModItemsLinggenMixin {
    @Inject(method = "<clinit>", at = @At("HEAD"), remap = false, require = 1)
    private static void kx$installVoidTransferBeforeBooks(CallbackInfo callback) {
        VoidTransferBootstrap.ensureInstalled();
    }
}
