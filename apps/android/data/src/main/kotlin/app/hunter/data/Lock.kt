package app.hunter.data

import java.nio.ByteBuffer
import java.security.GeneralSecurityException
import java.security.SecureRandom
import java.text.Normalizer
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/** Contraseña opcional de un archivo .hunter, con el cifrado de Android. La forma se explica en `transfer/lock.ts`. */
object Lock {
    private const val ROUNDS = 600_000
    private const val HEADER = 40
    private const val TAG = 16
    private val MAGIC = "HUNTERC1".toByteArray(Charsets.US_ASCII)
    private const val DAMAGED = "El archivo está dañado o incompleto. No se ha cambiado nada."
    private const val WRONG = "La contraseña no es correcta o el archivo está dañado. No se ha cambiado nada."

    /** El archivo pide contraseña y no se ha dado ninguna. */
    class NeedsPassword : Exception("El archivo pide contraseña.")

    fun isLocked(bytes: ByteArray) = bytes.size >= MAGIC.size && MAGIC.indices.all { bytes[it] == MAGIC[it] }

    fun lock(zip: ByteArray, password: String): ByteArray {
        val random = SecureRandom(); val salt = ByteArray(16).also(random::nextBytes); val nonce = ByteArray(12).also(random::nextBytes)
        val header = ByteBuffer.allocate(HEADER).put(MAGIC).putInt(ROUNDS).put(salt).put(nonce).array()
        return header + cipher(Cipher.ENCRYPT_MODE, password, header, ROUNDS).doFinal(zip)
    }

    fun unlock(bytes: ByteArray, password: String): ByteArray {
        if (bytes.size <= HEADER + TAG) throw Package.FileException(DAMAGED)
        val rounds = ByteBuffer.wrap(bytes).getInt(8)
        // Un número enorme de vueltas bloquearía el teléfono.
        if (rounds !in 100_000..5_000_000) throw Package.FileException(DAMAGED)
        if (password.isEmpty()) throw Package.FileException(WRONG)
        return try { cipher(Cipher.DECRYPT_MODE, password, bytes.copyOf(HEADER), rounds).doFinal(bytes, HEADER, bytes.size - HEADER) } catch (_: GeneralSecurityException) { throw Package.FileException(WRONG) }
    }

    private fun cipher(mode: Int, password: String, header: ByteArray, rounds: Int): Cipher {
        val spec = PBEKeySpec(Normalizer.normalize(password, Normalizer.Form.NFC).toCharArray(), header.copyOfRange(12, 28), rounds, 256)
        val key = try { SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded } finally { spec.clearPassword() }
        return Cipher.getInstance("AES/GCM/NoPadding").apply { init(mode, SecretKeySpec(key, "AES"), GCMParameterSpec(TAG * 8, header, 28, 12)); updateAAD(header) }
    }
}
