package com.kx.registryfix.mixin;

import com.kx.registryfix.bootstrap.VoidTransferBootstrap;

import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Coerce;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Installs runtime spells before ModItems enumerates them into item registrations. */
@Mixin(targets = "com.xiaoxiang.cultivation.registry.ModItems", remap = false)
public abstract class ModItemsLinggenMixin {
    @Inject(method = "<clinit>", at = @At("HEAD"), remap = false, require = 1)
    private static void kx$installVoidTransferBeforeBooks(CallbackInfo callback) {
        VoidTransferBootstrap.ensureInstalled();
    }

    // 0.3.377: only the fourth get() resolves a dynamic SPELL_BOOKS_EXTRA entry.
    // Remote registry sync can clear its value without removing the map key.
    // Match the existing absent-key path; orderedSpellBookSpells skips null.
    @Redirect(method = "spellBookItem(Lcom/xiaoxiang/cultivation/cultivation/spell/Spell;)Lnet/minecraft/world/item/Item;",
        at = @At(value = "INVOKE", ordinal = 3,
            target = "Lnet/minecraftforge/registries/RegistryObject;get()Ljava/lang/Object;"),
        remap = false, require = 1, expect = 1, allow = 1)
    private static Object kx$presentExtraBook(@Coerce Object entry) {
        try {
            // The offline builder has Mixin but not Forge on its compile classpath.
            if (!Boolean.TRUE.equals(entry.getClass().getMethod("isPresent").invoke(entry))) {
                return null;
            }
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException("Cannot check Forge spell book registration", e);
        }
        return ((java.util.function.Supplier<?>) entry).get();
    }
}
