package com.kx.registryfix.mixin;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** The persistent KubeJS spawn controller is the sole owner of this spawn rule. */
@Mixin(targets = "com.fenjue.xiaoyan.XiaoYanSpawner", remap = false)
public abstract class XiaoYanSpawnerMixin {
    @Inject(method = "onServerTick", at = @At("HEAD"), cancellable = true, remap = false, require = 1)
    private static void kx$disableRandomSpawn(CallbackInfo callback) {
        callback.cancel();
    }
}
