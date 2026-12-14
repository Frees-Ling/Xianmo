package com.kx.registryfix.bootstrap;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;

/** Uses the upstream installer; never creates a second, incompatible placeholder item. */
public final class VoidTransferBootstrap {
    private VoidTransferBootstrap() {}

    public static synchronized void ensureInstalled() {
        try {
            ClassLoader loader = VoidTransferBootstrap.class.getClassLoader();
            Class<?> installer = Class.forName(
                "com.xiaoxiang.linggen.voidtransfer.VoidTransferSpell", true, loader);
            installer.getMethod("install").invoke(null);

            // Upstream install() catches Throwable, so a normal return is not proof of success.
            Class<?> spellType = Class.forName(
                "com.xiaoxiang.cultivation.cultivation.spell.Spell", true, loader);
            Object[] spells = (Object[]) spellType.getMethod("values").invoke(null);
            Method id = spellType.getMethod("id");
            int matches = 0;
            for (Object spell : spells) {
                if ("void_transfer".equals(id.invoke(spell))) matches++;
            }
            if (matches != 1) {
                throw new IllegalStateException("Expected exactly one void_transfer spell; found " + matches);
            }
            System.out.println("[Xianmo registry fix] void_transfer installed before spell book registration");
        } catch (ReflectiveOperationException | LinkageError failure) {
            Throwable cause = failure instanceof InvocationTargetException
                ? ((InvocationTargetException) failure).getTargetException() : failure;
            throw new IllegalStateException(
                "[Xianmo registry fix] Cannot install void_transfer before ModItems initialization. "
                + "Use the same Xiaoxiang 0.3.377, Linggen 2.9.2 and patched kxtest on all peers.", cause);
        }
    }
}
