package app.hunter.data

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Transaction
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

/** Un registro completo en JSON, con las columnas que hacen falta para buscarlo. */
@Entity(tableName = "records", primaryKeys = ["kind", "id"], indices = [Index("kind", "date"), Index("kind", "programId"), Index("kind", "status")])
data class RecordRow(val kind: String, val id: String, val date: String?, val programId: String?, val status: String?, val json: String)

/** Lo que hay que borrar, por tipo e identificador. */
data class RecordKey(val kind: String, val id: String)

@Dao
abstract class RecordDao {
    @Query("SELECT * FROM records ORDER BY kind, id") abstract suspend fun all(): List<RecordRow>
    @Query("SELECT * FROM records WHERE kind = :kind ORDER BY date, id") abstract fun watch(kind: String): Flow<List<RecordRow>>
    @Query("SELECT * FROM records WHERE kind = :kind AND id = :id") abstract suspend fun find(kind: String, id: String): RecordRow?
    @Upsert abstract suspend fun put(rows: List<RecordRow>)
    @Query("DELETE FROM records WHERE kind = :kind AND id = :id") abstract suspend fun remove(kind: String, id: String)
    @Query("DELETE FROM records") abstract suspend fun clear()

    /** Todo o nada: un cálculo del motor puede cambiar varias tablas a la vez. */
    @Transaction open suspend fun apply(rows: List<RecordRow>, removed: List<RecordKey>) { removed.forEach { remove(it.kind, it.id) }; put(rows) }
    @Transaction open suspend fun replace(rows: List<RecordRow>) { clear(); put(rows) }
}

@Database(entities = [RecordRow::class], version = 1)
abstract class HunterDatabase : RoomDatabase() {
    abstract fun records(): RecordDao

    companion object {
        fun open(context: Context, name: String = "hunter.db") = Room.databaseBuilder(context, HunterDatabase::class.java, name).build()
    }
}
