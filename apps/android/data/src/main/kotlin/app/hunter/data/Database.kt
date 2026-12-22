package app.hunter.data

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Transaction

/**
 * Un registro en JSON, con las columnas que hacen falta para buscarlo.
 * Android no puede leer filas de más de 2 MB: los registros grandes ocupan varias, numeradas en `part`.
 */
@Entity(tableName = "records", primaryKeys = ["kind", "id", "part"], indices = [Index("kind", "date"), Index("kind", "programId"), Index("kind", "status")])
data class RecordRow(val kind: String, val id: String, val part: Int, val date: String?, val programId: String?, val status: String?, val json: String)
data class RecordKey(val kind: String, val id: String)

@Dao
abstract class RecordDao {
    @Query("SELECT * FROM records WHERE kind NOT IN (:except) ORDER BY rowid") abstract suspend fun all(except: List<String>): List<RecordRow>
    @Query("SELECT * FROM records WHERE kind = :kind AND id = :id ORDER BY part") abstract suspend fun find(kind: String, id: String): List<RecordRow>
    @Insert abstract suspend fun insert(rows: List<RecordRow>)
    @Query("DELETE FROM records WHERE kind = :kind AND id = :id") abstract suspend fun remove(kind: String, id: String)
    @Query("DELETE FROM records WHERE kind = :kind") abstract suspend fun clear(kind: String)

    /** Todo o nada: una acción puede cambiar varias tablas a la vez. */
    @Transaction open suspend fun apply(clear: List<String>, removed: List<RecordKey>, rows: List<RecordRow>) {
        clear.forEach { clear(it) }
        (removed + rows.map { RecordKey(it.kind, it.id) }.distinct()).forEach { remove(it.kind, it.id) }
        insert(rows)
    }
}

@Database(entities = [RecordRow::class], version = 1)
abstract class HunterDatabase : RoomDatabase() {
    abstract fun records(): RecordDao

    companion object {
        fun open(context: Context, name: String = "hunter.db") = Room.databaseBuilder(context, HunterDatabase::class.java, name).build()
    }
}
